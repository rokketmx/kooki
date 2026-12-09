import type { ApplyTurnOutput, ModelDoc, StateUpdate } from "@/lib/ai/apply-turn";
import { applyToDoc, planUpdates, type ApplyContext, type Planned } from "@/lib/memory/apply";
import { ARCHIVE_DOCS, findItem, type ArchiveDoc, type ArchivedItem } from "@/lib/memory/archive";
import type { LoadedDocs } from "@/lib/memory/schema";
import type { Hint } from "@/lib/proactive";
import { daysBetween } from "@/lib/time";

// The pure steps of a turn around the model call: no database, no logger, so the demo's browser can
// play a scripted reply with the same rules as the server (ARCHITECTURE §6).

type Json = Record<string, unknown>;
type Written = Partial<Record<ModelDoc, unknown>>;

// The items this document's archive operations would take out, read from the documents loaded for the turn.
export function toArchive({ doc, ops }: Planned, docs: LoadedDocs): ArchivedItem[] {
  if (!(ARCHIVE_DOCS as readonly string[]).includes(doc)) return [];
  const content = docs[doc as ArchiveDoc] as Json | undefined;
  if (!content) return [];
  // One copy per item, even if the model asks to archive the same id twice.
  const ids = new Set(ops.flatMap((op) => (op.op === "archive" && op.id ? [op.id] : [])));
  return [...ids].flatMap((id) => {
    const found = findItem(doc as ArchiveDoc, content, id);
    return found ? [{ doc: doc as ArchiveDoc, ...found }] : [];
  });
}

// The demo's version of saveUpdates (ARCHITECTURE §6): the same checks, applied to the documents the
// browser sent, with nothing written anywhere. `archived` holds the copies of items that really left
// their document, for the demo's own archive in the browser.
export type AppliedResult = { written: Written; archived: ArchivedItem[]; dropped: number };

export function applyUpdates(updates: readonly StateUpdate[], ctx: ApplyContext, docs: LoadedDocs): AppliedResult {
  const { planned, dropped } = planUpdates(updates);
  const written: AppliedResult["written"] = {};
  const archived: ArchivedItem[] = [];
  let skipped = 0;
  for (const plan of planned) {
    const applied = applyToDoc(plan.doc, docs[plan.doc], plan.ops, ctx);
    if (applied === "invalid" || applied.applied === 0) {
      skipped += plan.ops.length;
      continue;
    }
    skipped += plan.ops.length - applied.applied;
    const content = applied.content as Json;
    written[plan.doc] = content;
    archived.push(...toArchive(plan, docs).filter((copy) => !findItem(copy.doc, content, copy.item.id)));
  }
  return { written, archived, dropped: dropped + skipped };
}

// When the model can't answer, the capture still isn't lost: it goes to parked ideas.
const PARKED_MAX = 280;

export function parkedUpdate(input: string): StateUpdate {
  const text = input.length > PARKED_MAX ? `${input.slice(0, PARKED_MAX - 1).trimEnd()}…` : input;
  return { doc: "parking_lot", op: "add", data: { text } };
}

export type Reply = {
  text: string;
  question: string | null;
  next_action: { title: string; minutes: number } | null;
  hint: Hint | null;
};

// A question is only shown with the hint it's about, so "Why are you asking me this?" always has an
// answer; a hint_id that isn't one of this turn's hints drops both. The evidence sent to the browser
// is the code's, never the model's. Exclamation marks go too (calm tone, kooki's rules).
const calm = (value: string) => value.replace(/[¡!]/g, "").trim();

export function cleanReply(reply: ApplyTurnOutput["assistant_reply"], hints: readonly Hint[]): Reply {
  const hint = reply.hint_id ? (hints.find((h) => h.id === reply.hint_id) ?? null) : null;
  const question = hint && reply.question ? calm(reply.question) : "";
  return {
    text: calm(reply.text) || reply.text,
    question: question || null,
    next_action: reply.next_action ?? null,
    hint: question ? hint : null,
  };
}

// What this turn's new events ask for, with their dates, so the Now Card can confirm it: "Noted: the
// payment for the festival is due Tuesday". Computed by code; the model never does dates. No promise
// of a reminder here: the payment_due and school_prep hints only show when the person opens kooki.
export type Deadline = { kind: "payment" | "bring"; title: string; date: string; in_days: number; amount?: number; bring?: string };

export function deadlinesFor(before: LoadedDocs["calendar_context"], written: Written, today: string): Deadline[] {
  const known = new Set((before?.events ?? []).map((event) => event.id));
  const added = ((written.calendar_context as LoadedDocs["calendar_context"])?.events ?? []).filter((event) => !known.has(event.id));
  return added.flatMap((event): Deadline[] => [
    ...(event.payment && !event.payment.paid && event.payment.due >= today
      ? [{ kind: "payment" as const, title: event.title, date: event.payment.due, in_days: daysBetween(today, event.payment.due), amount: event.payment.amount }]
      : []),
    ...(event.bring?.length && event.date >= today
      ? [{ kind: "bring" as const, title: event.title, date: event.date, in_days: daysBetween(today, event.date), bring: event.bring.join(", ") }]
      : []),
  ]);
}
