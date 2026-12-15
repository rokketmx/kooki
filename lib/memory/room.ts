import type { ModelDoc } from "@/lib/ai/apply-turn";
import { applyToDoc, type ApplyContext, type Planned } from "./apply";
import { changeItem, listItems } from "./docs";

// A document row holds 4 KB at most (memory_docs, ARCHITECTURE §2) and a list 50 items (schema.ts). Parked
// ideas, follow-ups and one-off events only grow, so one day the next idea wouldn't fit and the capture
// would fail. Before that write, the oldest go to Archived, as the assistant's archive does, and the
// answer says so. Nothing is lost: "Mi memoria" → Archivado brings each one back.
export const DOC_BYTES = 4096;

type Json = Record<string, unknown>;

// What Postgres counts (octet_length(content::text)): jsonb prints a space after each ":" and ",".
export function storedBytes(value: unknown): number {
  if (Array.isArray(value)) return 2 + value.reduce<number>((sum, v) => sum + storedBytes(v), 0) + Math.max(0, value.length - 1) * 2;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    return 2 + entries.reduce((sum, [k, v]) => sum + storedBytes(k) + 2 + storedBytes(v), 0) + Math.max(0, entries.length - 1) * 2;
  }
  return new TextEncoder().encode(JSON.stringify(value) ?? "null").length;
}

type Event = { id: string; date?: string };
type Followup = { id: string; status?: string };

// Which items go first: what's over (a done follow-up, a past event) before the oldest of the rest.
const ORDER: Partial<Record<ModelDoc, (content: Json, today: string) => string[]>> = {
  parking_lot: (content) => listItems("parking_lot", content).map((idea) => idea.id),
  followups: (content) => {
    const items = listItems("followups", content) as Followup[];
    return [...items.filter((item) => item.status === "done"), ...items.filter((item) => item.status !== "done")].map((item) => item.id);
  },
  calendar_context: (content, today) => {
    const events = (Array.isArray(content.events) ? content.events : []) as Event[];
    return [...events]
      .sort((a, b) => Number((b.date ?? "") < today) - Number((a.date ?? "") < today) || (a.date ?? "").localeCompare(b.date ?? ""))
      .map((event) => event.id);
  },
};

const without = (doc: ModelDoc, content: Json, ids: readonly string[]) =>
  ids.reduce((left, id) => (changeItem(doc as never, left, id, () => null) as Json | null) ?? left, content);

// The ids to archive before this document's updates so they all fit: none when they already do, or when
// nothing could be done about it.
export function makeRoom(plan: Planned, current: unknown, ctx: ApplyContext): string[] {
  const order = ORDER[plan.doc];
  if (!order || typeof current !== "object" || current === null) return [];
  const fits = (ids: readonly string[]) => {
    const applied = applyToDoc(plan.doc, without(plan.doc, current as Json, ids), plan.ops, ctx);
    return applied === "invalid" ? null : { applied: applied.applied, small: storedBytes(applied.content) <= DOC_BYTES };
  };
  const now = fits([]);
  if (!now || (now.small && now.applied === plan.ops.length)) return [];
  const candidates = order(current as Json, ctx.now.date);
  const best = fits(candidates);
  if (!best || !best.small || best.applied < now.applied) return [];
  for (let n = 1; n <= candidates.length; n++) {
    const room = fits(candidates.slice(0, n));
    if (room && room.small && room.applied === best.applied) return candidates.slice(0, n);
  }
  return [];
}
