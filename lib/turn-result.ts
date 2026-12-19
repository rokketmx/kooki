import type { ApplyTurnOutput, ModelDoc, StateUpdate } from "@/lib/ai/apply-turn";
import { applyToDoc, planUpdates, type ApplyContext, type Planned } from "@/lib/memory/apply";
import { ARCHIVE_DOCS, findItem, type ArchiveDoc, type ArchivedItem } from "@/lib/memory/archive";
import { IDEA_WRITTEN_MAX, type LoadedDocs } from "@/lib/memory/schema";
import { clashKey, findClashes, type Clash } from "@/lib/clashes";
import type { Hint } from "@/lib/proactive";
import { todayEvents } from "@/lib/schedule";
import { daysBetween, minutesToClock, type LocalNow } from "@/lib/time";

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

// What a turn tried to file, for the logs: document and operation, only from the known lists, never content.
export const triedToFile = (updates: readonly StateUpdate[]): string[] =>
  planUpdates(updates).planned.flatMap(({ doc, ops }) => ops.map(({ op }) => `${doc}/${op}`));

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

// When the model can't answer, the capture still isn't lost: it goes to parked ideas, whole. kooki writes
// up to 350 characters in an idea, so a long one is kept in several, cut between sentences where it can
// be. Each piece but the last has at least 250, so the 2,000 a capture may have fit in 8, the most a turn writes.
const PARKED_MAX = IDEA_WRITTEN_MAX;
const PARKED_MIN = 250;

export function parkedUpdates(input: string): StateUpdate[] {
  const pieces: string[] = [];
  let rest = input.replace(/\s+/g, " ").trim();
  while (rest.length > PARKED_MAX) {
    const head = rest.slice(0, PARKED_MAX + 1);
    const sentence = Math.max(...[". ", "? ", "! ", "; "].map((end) => head.lastIndexOf(end)));
    const space = head.lastIndexOf(" ");
    const cut = sentence >= PARKED_MIN ? sentence + 1 : space >= PARKED_MIN ? space : PARKED_MAX;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces.map((text) => ({ doc: "parking_lot", op: "add", data: { text } }));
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

// A currency next to a number ("80 euros", "€80"). "$" stays: it's how the app writes every amount.
const CURRENCY = /[€£]\s?(?=\d)|(?<=\d)\s?(?:[€£]|(?:euros?|eur|pounds?|libras?|gbp|dollars?|dólares?|usd|pesos?|mxn)(?![\p{L}\d]))/giu;

// The model adds a currency nobody mentioned. Only one the person wrote stays; without words of theirs to
// compare (a photo, a scripted reply) nothing is touched.
function ownCurrency(value: string, said: string | null): string {
  if (said === null) return value;
  const words = said.toLocaleLowerCase();
  // "$500" may come back as "500 pesos" or "500 dollars": that's the person's own "$".
  const theirs = (match: string) => words.includes(match.trim().toLocaleLowerCase()) || (words.includes("$") && /peso|mxn|d[oó]l|usd/i.test(match));
  return value.replace(CURRENCY, (match) => (theirs(match) ? match : ""));
}

// "text" only says what was filed: a question there would be a second one, with no "Why?" (kooki-memoria).
// Its sentences that ask something go, unless that's all there is.
function noQuestions(value: string): string {
  const told = value.split(/(?<=[.?!])\s+/).filter((sentence) => !sentence.includes("?"));
  return told.length > 0 ? told.join(" ") : value;
}

// `said`: what the person wrote this turn, or null when there's a photo or nothing to compare.
export function cleanReply(reply: ApplyTurnOutput["assistant_reply"], hints: readonly Hint[], said: string | null): Reply {
  const clean = (value: string) => calm(ownCurrency(value, said));
  const hint = reply.hint_id ? (hints.find((h) => h.id === reply.hint_id) ?? null) : null;
  const question = hint && reply.question ? clean(reply.question) : "";
  return {
    text: clean(noQuestions(reply.text)) || reply.text,
    question: question || null,
    next_action: reply.next_action ? { ...reply.next_action, title: ownCurrency(reply.next_action.title, said) } : null,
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

// What this turn did to the agenda, for the Now Card (USER-FLOWS I2, I3, I6): the weekly events it
// proposed or moved, waiting for the person's tap; the clashes it brought (not the ones that were already
// there: those come up as the schedule_clash hint); and when to leave for the next trip today.
// Computed by code from the documents before and after the turn.
export type Weekly = { id: string; title: string; days: number[]; start: string; member: string | null };
type Leave = { title: string; start: string; leave_at: string };
export type Agenda = { weekly: Weekly[]; clashes: Clash[]; leave: Leave | null };
export const NO_AGENDA: Agenda = { weekly: [], clashes: [], leave: null };

export function agendaFor(before: LoadedDocs, written: Written, now: LocalNow): Agenda {
  const calendar = (written.calendar_context as LoadedDocs["calendar_context"]) ?? before.calendar_context;
  const family = (written.family as LoadedDocs["family"]) ?? before.family;
  const nickname = (id: string | undefined) => family?.members.find((member) => member.id === id)?.nickname ?? null;

  // New ones, and confirmed ones this turn moved to another day or time (they wait for a tap again).
  const waiting = new Set((before.calendar_context?.recurring ?? []).filter((event) => event.status === "proposed").map((event) => event.id));
  const weekly = (calendar?.recurring ?? [])
    .filter((event) => event.status === "proposed" && !waiting.has(event.id))
    .map((event) => ({ id: event.id, title: event.title, days: event.days, start: event.start, member: nickname(event.member_id) }));

  const already = new Set(findClashes(before.calendar_context, now).map(clashKey));
  const clashes = findClashes(calendar, now).filter((clash) => !already.has(clashKey(clash)));

  // The next thing today that needs a trip (a meeting at the office needs none).
  const next = todayEvents(calendar, now).find((event) => event.leave_minutes > 0 && event.start - event.leave_minutes > now.minutes);
  const leave = next
    ? { title: next.title, start: minutesToClock(next.start), leave_at: minutesToClock(next.start - next.leave_minutes) }
    : null;
  return { weekly, clashes, leave };
}
