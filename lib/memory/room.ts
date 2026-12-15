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

// A turn files this many at most, however much the model adds (a flyer could ask for 8 long items).
const MAX_ROOM = 8;

type Dated = { id: string; created_at?: string; date?: string; status?: string };
const oldest = (items: Dated[]) => [...items].sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "")).map((item) => item.id);

// Which items may go, first to last: the oldest ideas; closed follow-ups before the oldest open ones; and
// only events already past, never one still to come.
const ORDER: Partial<Record<ModelDoc, (content: Json, today: string) => string[]>> = {
  parking_lot: (content) => oldest(listItems("parking_lot", content) as Dated[]),
  followups: (content) => {
    const items = listItems("followups", content) as Dated[];
    return [...oldest(items.filter((item) => item.status === "done")), ...oldest(items.filter((item) => item.status !== "done"))];
  },
  calendar_context: (content, today) => {
    const events = (Array.isArray(content.events) ? content.events : []) as Dated[];
    return events
      .filter((event) => (event.date ?? today) < today)
      .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))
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
  const candidates = order(current as Json, ctx.now.date).slice(0, MAX_ROOM);
  const best = fits(candidates);
  if (!best || !best.small || best.applied < now.applied) return [];
  for (let n = 1; n <= candidates.length; n++) {
    const room = fits(candidates.slice(0, n));
    if (room && room.small && room.applied === best.applied) return candidates.slice(0, n);
  }
  return [];
}
