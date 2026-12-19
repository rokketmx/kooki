import { z } from "zod";
import type { ModelDoc, StateUpdate } from "@/lib/ai/apply-turn";
import { MODEL_DOCS, readableDay } from "@/lib/ai/apply-turn";
import { choreStatus, cycleOf, groceryStatus } from "@/lib/cycles";
import { addDays, clockToMinutes, minutesToClock, resolveDay, type LocalNow } from "@/lib/time";
import { nextReview } from "./ideas";
import { DOC_SCHEMAS, IDEA_WRITTEN_MAX, text, type DocData } from "./schema";

// Applies the model's state_updates to one document (kooki-memoria, "Límites duros"). The model's
// output is untrusted: each update is checked on its own and dropped if anything is off (unknown doc
// or op, id that isn't in the document, data that doesn't fit). The server sets ids, dates, cycles
// and statuses; the result is validated with DOC_SCHEMAS after every update.

export type ApplyContext = {
  at: Date;
  now: LocalNow;
  source: "text" | "voice" | "photo" | "shared";
  // The stored photo of this turn, if any: set by the server, never by the model.
  photoKey?: string;
  profile: DocData["profile_rules"];
  familyIds: ReadonlySet<string>;
  // Hours until a follow-up's check, per contact, learned from how long each one takes to answer
  // (lib/learning.ts, active followup_hours). Anyone else gets profile.followup_hours.
  followupHours?: (contact: string | null) => number | undefined;
};

type Docs = DocData;
type Op = { op: "add" | "update" | "archive"; id?: string; words?: string; data: Record<string, unknown> };

const OPS = ["add", "update", "archive"] as const;
const clock = z.iso.time({ precision: -1 });
// The day as said ("friday", "in_3_days"): resolveDay turns it into a date.
const saidDay = z.string().refine(readableDay);

// ---- What the model may send in `data`, per document. Unknown fields are stripped, never stored.
const groceryData = z.object({ name: text(60).optional(), on_list: z.boolean().optional(), bought_today: z.boolean().optional() });
const choreData = z.object({ name: text(60).optional(), done_today: z.boolean().optional() });
// Nickname only (kooki-memoria): one or two words, no digits, nothing that reads like an age.
const AGE = /\b(años|anos|year|years|yo|meses|months)\b/i;
const familyData = z.object({
  nickname: text(30).refine((value) => value.split(/\s+/).length <= 2 && !/\d/.test(value) && !AGE.test(value)),
});
const followupData = z.object({
  topic: text(80).optional(),
  contact: text(60).nullish(),
  status: z.enum(["pending_send", "waiting_reply", "done"]).optional(),
});
const mealData = z.object({
  label: text(60).optional(),
  time: clock.optional(),
  kcal_est: z.number().int().min(0).max(5000).optional(),
});
const KIND = z.enum(["meal", "meeting", "social", "school", "activity", "other"]);
// A school fee, not a mortgage: a bigger number read from a photo is more likely injected than real.
const MAX_PAYMENT = 20_000;
const eventData = z.object({
  title: text(80).optional(),
  kind: KIND.optional(),
  day: saidDay.optional(),
  start: clock.optional(),
  repeat_days: z.array(z.number().int().min(1).max(7)).max(7).optional(),
  leave_minutes: z.number().int().min(0).max(180).optional(),
  bring: z.array(text(40)).max(10).optional(),
  member_id: z.string().optional(),
  // A payment that comes with the event (a school fee): the due date comes like the event's own.
  payment_amount: z.number().min(0).max(MAX_PAYMENT).optional(),
  payment_due: saidDay.optional(),
  paid: z.boolean().optional(),
});
const ideaData = z.object({ text: text(IDEA_WRITTEN_MAX) });
const profileData = z.object({ low_energy: z.boolean() });

export const EMPTY: { [K in Exclude<ModelDoc, "profile_rules">]: Docs[K] } = {
  groceries: { items: [] },
  household: { chores: [] },
  family: { members: [] },
  followups: { items: [] },
  nutrition_log: { days: {} },
  calendar_context: { events: [], recurring: [] },
  parking_lot: { ideas: [] },
};

const uuid = () => crypto.randomUUID();
const appendDay = (days: readonly string[], today: string) => [...new Set([...days, today])].sort().slice(-20);
const sameText = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

// Each handler returns the new document, or null to drop the update.
type Handler<D> = (doc: D, op: Op, ctx: ApplyContext) => D | null;

const groceries: Handler<Docs["groceries"]> = (doc, op, { now }) => {
  if (op.op === "archive") return removeById(doc, "items", op.id);
  const data = groceryData.safeParse(op.data);
  if (!data.success) return null;
  const { name, on_list, bought_today } = data.data;
  // "Add milk" when milk is already tracked updates it instead of duplicating it.
  const existing = op.op === "update" ? doc.items.find((item) => item.id === op.id) : doc.items.find((item) => name && sameText(item.name, name));
  if (op.op === "update" && !existing) return null;
  const base = existing ?? (name ? { id: uuid(), name, purchases: [], avg_cycle_days: null, status: "ok" as const } : null);
  if (!base) return null;
  const purchases = bought_today ? appendDay(base.purchases, now.date) : base.purchases;
  const cycle = cycleOf(purchases, now.date);
  const status = bought_today || on_list === false ? groceryStatus(cycle, "ok") : on_list ? "on_list" : base.status;
  const item = { ...base, name: op.op === "update" ? (name ?? base.name) : base.name, purchases, avg_cycle_days: cycle.avg_cycle_days, status };
  return { items: existing ? doc.items.map((i) => (i.id === item.id ? item : i)) : [...doc.items, item] };
};

// "I paid the power bill" comes back as an update of "Dark clothes". Like a follow-up (namesItem), a chore only
// changes when the person's words name it; "ya lo hice" names none, and is taken for the one the model chose.
// Looser than a follow-up, so a verb's forms match ("lavé los platos" is "Lavar trastes"): 3 letters are enough.
const DID_IT = /(?<!\p{L})(?:hice|hicimos|hecho|did|done|termin[eé]|finished|list[oa])(?!\p{L})/giu;
const starts = (value: string) => stems(value.replace(DID_IT, " ")).map((word) => word.slice(0, 3));
const namesOther = (words: string, chore: string) => {
  const said = starts(words);
  const known = new Set(starts(chore));
  return said.length > 0 && !said.some((start) => known.has(start));
};

const household: Handler<Docs["household"]> = (doc, op, { now }) => {
  if (op.op === "archive") return removeById(doc, "chores", op.id);
  const data = choreData.safeParse(op.data);
  if (!data.success) return null;
  const { done_today } = data.data;
  const current = op.op === "update" ? doc.chores.find((c) => c.id === op.id) : undefined;
  if (op.op === "update" && !current) return null;
  const other = !!current && !!op.words && namesOther(op.words, current.name);
  // A name that has nothing to do with the words is the wrong chore's again.
  const given = data.data.name;
  const name = other && (!given || namesOther(op.words!, given)) ? op.words!.slice(0, 60) : given;
  const existing = current && !other ? current : doc.chores.find((c) => name && sameText(c.name, name));
  const base = existing ?? (name ? { id: uuid(), name, history: [], avg_cycle_days: null, status: "ok" as const } : null);
  if (!base) return null;
  const history = done_today ? appendDay(base.history, now.date) : base.history;
  const cycle = cycleOf(history, now.date);
  const chore = { ...base, name: current && !other ? (name ?? base.name) : base.name, history, avg_cycle_days: cycle.avg_cycle_days, status: choreStatus(cycle) };
  return { chores: existing ? doc.chores.map((c) => (c.id === chore.id ? chore : c)) : [...doc.chores, chore] };
};

const family: Handler<Docs["family"]> = (doc, op) => {
  if (op.op === "archive") return removeById(doc, "members", op.id);
  const data = familyData.safeParse(op.data);
  if (!data.success) return null;
  const { nickname } = data.data;
  if (op.op === "add") {
    if (doc.members.some((m) => sameText(m.nickname, nickname))) return null;
    return { members: [...doc.members, { id: uuid(), nickname }] };
  }
  if (!doc.members.some((m) => m.id === op.id)) return null;
  return { members: doc.members.map((m) => (m.id === op.id ? { ...m, nickname } : m)) };
};

// Words that tell one follow-up from another: no accents, cut to a stem, without the ones any of them has
// ("I already sent it to her", "ya me contestaron").
const FILLER =
  /^(?:the|and|for|her|him|his|she|they|them|their|our|with|from|about|this|that|have|has|already|just|got|back|still|today|yesterday|sen[dt]|repl\w+|answer\w*|wait\w*|con|por|del|los|las|les|una|uno|que|para|sobre|esta|este|eso|esa|hoy|ayer|sigo|todavia|mand\w+|envi\w+|contest\w+|respond\w+|respuesta|esper\w+)$/;
const stems = (value: string) =>
  (value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? []).filter((word) => !FILLER.test(word)).map((word) => word.slice(0, 5));
const shareWords = (a: string, b: string) => {
  const known = new Set(stems(a));
  return stems(b).some((word) => known.has(word));
};

// The model files "I sent Carlos the proposal" under the only report still to send, and the report is lost.
// So an item only changes when the person's words name it. Without a name ("ya la mandé", "they said yes") it
// has to be the only one that was waiting for that.
type Followup = Docs["followups"]["items"][number];
function namesItem(words: string, item: Followup, items: readonly Followup[], answered: boolean): boolean {
  if (shareWords(words, `${item.topic} ${item.contact ?? ""}`)) return true;
  if (!answered && stems(words).length > 0) return false;
  const before = answered ? "waiting_reply" : "pending_send";
  return item.status === before && items.filter((other) => other.status === before).length === 1;
}

const followups: Handler<Docs["followups"]> = (doc, op, { at, profile, followupHours }) => {
  if (op.op === "archive") return removeById(doc, "items", op.id);
  const data = followupData.safeParse(op.data);
  if (!data.success) return null;
  const { contact, status } = data.data;
  const { words } = op;
  const current = op.op === "update" ? doc.items.find((item) => item.id === op.id) : undefined;
  if (op.op === "update" && !current) return null;
  // Something already sent isn't "still to send" again: "mándale la cotización" while the networks quote
  // waits for an answer is another quote.
  const back = !!current && status === "pending_send" && current.status !== "pending_send";
  const other = back || (!!current && !!words && !namesItem(words, current, doc.items, status === "done"));
  // A new one is named by the model when that fits what the person said, otherwise by their words.
  const named = data.data.topic && (!other || (!!words && shareWords(words, data.data.topic))) ? data.data.topic : undefined;
  const topic = named ?? (!current || other ? words : undefined);
  const checkAt = (who: string | null) =>
    new Date(at.getTime() + (followupHours?.(who) ?? profile.followup_hours) * 3_600_000).toISOString();
  if (!current || other) {
    if (!topic) return null;
    const who = contact ?? null;
    const next = status ?? "pending_send";
    const item = {
      id: uuid(),
      topic,
      contact: who,
      status: next,
      created_at: at.toISOString(),
      next_check_at: checkAt(who),
      ...(next === "done" && { done_at: at.toISOString() }),
    };
    return { items: [...doc.items, item] };
  }
  const who = contact === undefined ? current.contact : contact;
  const next = status ?? current.status;
  // Once it's sent, the wait for a reply starts now.
  const restart = next === "waiting_reply" && current.status !== "waiting_reply";
  const { done_at: doneAt, ...rest } = current;
  const item = {
    ...rest,
    topic: topic ?? current.topic,
    contact: who,
    status: next,
    next_check_at: restart ? checkAt(who) : current.next_check_at,
    // When it was answered (what followup_hours learns from); reopening it clears that.
    ...(next === "done" && { done_at: current.status === "done" && doneAt ? doneAt : at.toISOString() }),
  };
  return { items: doc.items.map((i) => (i.id === item.id ? item : i)) };
};

const KEEP_DAYS = 7;

const nutritionLog: Handler<Docs["nutrition_log"]> = (doc, op, { now, source, photoKey, profile }) => {
  const oldest = addDays(now.date, -(KEEP_DAYS - 1));
  const kept = Object.fromEntries(Object.entries(doc.days).filter(([date]) => date >= oldest));
  if (op.op === "archive") {
    const days = Object.fromEntries(Object.entries(kept).map(([date, d]) => [date, { meals: d.meals.filter((m) => m.id !== op.id) }]));
    return Object.values(days).flatMap((d) => d.meals).length < Object.values(kept).flatMap((d) => d.meals).length ? { days } : null;
  }
  const data = mealData.safeParse(op.data);
  if (!data.success) return null;
  const { label, time, kcal_est } = data.data;
  // kcal only exist in calories mode, as an estimate rounded to tens.
  const kcal = profile.nutrition_mode === "calories" && kcal_est !== undefined ? { kcal_est: Math.round(kcal_est / 10) * 10 } : {};
  if (op.op === "add") {
    if (!label) return null;
    const at = time && clockToMinutes(time) <= now.minutes ? time : minutesToClock(now.minutes);
    const photo = source === "photo" && photoKey ? { photo_key: photoKey } : {};
    const meals = [...(kept[now.date]?.meals ?? []), { id: uuid(), time: at, label, source, ...photo, ...kcal }];
    return { days: { ...kept, [now.date]: { meals } } };
  }
  let found = false;
  const days = Object.fromEntries(
    Object.entries(kept).map(([date, d]) => [
      date,
      {
        meals: d.meals.map((m) => {
          if (m.id !== op.id) return m;
          found = true;
          return { ...m, label: label ?? m.label, time: time ?? m.time, ...kcal };
        }),
      },
    ]),
  );
  return found ? { days } : null;
};

type EventItem = Docs["calendar_context"]["events"][number];

// The payment after this update, or undefined when there is none. A due date given in the update wins;
// then the one already stored; then the event's own date. It's never after the event.
function paymentOf(data: z.infer<typeof eventData>, current: EventItem["payment"], eventDay: string, today: string): EventItem["payment"] {
  const amount = data.payment_amount ?? current?.amount;
  if (amount === undefined) return undefined;
  const given = data.payment_due && resolveDay(today, data.payment_due);
  // A due date given in the past becomes today, so the payment is still brought up.
  const due = !given ? (current?.due ?? eventDay) : given < today ? today : given;
  return { amount, due: due > eventDay ? eventDay : due, paid: data.paid ?? current?.paid ?? false };
}

const calendarContext: Handler<Docs["calendar_context"]> = (doc, op, { now, source, photoKey, familyIds }) => {
  if (op.op === "archive") {
    const events = doc.events.filter((e) => e.id !== op.id);
    const recurring = doc.recurring.filter((e) => e.id !== op.id);
    return events.length + recurring.length < doc.events.length + doc.recurring.length ? { events, recurring } : null;
  }
  const parsed = eventData.safeParse(op.data);
  if (!parsed.success) return null;
  // Only the person says a fee is paid: text in a photo never does (prompt injection).
  const data = source === "photo" ? { ...parsed.data, paid: undefined } : parsed.data;
  const member = data.member_id && familyIds.has(data.member_id) ? { member_id: data.member_id } : {};
  const start = data.start;

  if (op.op === "add") {
    if (!data.title) return null;
    const kind = data.kind ?? "other";
    if (data.repeat_days?.length) {
      if (!start) return null;
      // A new weekly event waits for the person's tap before it counts (status "proposed").
      const days = [...new Set(data.repeat_days)].sort();
      const event = { id: uuid(), title: data.title, days, start, kind, ...member, leave_minutes: data.leave_minutes ?? 0, bring: data.bring ?? [], status: "proposed" as const };
      return { ...doc, recurring: [...doc.recurring, event] };
    }
    // An event read from a photo comes from a flyer, and keeps the photo when it was stored.
    const from: EventItem["source"] = source === "photo" ? "flyer" : source;
    const date = (data.day && resolveDay(now.date, data.day)) || now.date;
    const payment = paymentOf({ ...data, paid: false }, undefined, date, now.date);
    const event = {
      id: uuid(),
      date,
      start: start ?? null,
      title: data.title,
      kind,
      ...member,
      ...(data.bring && { bring: data.bring }),
      ...(payment && { payment }),
      source: from,
      ...(source === "photo" && photoKey && { photo_key: photoKey }),
    };
    return { ...doc, events: [...doc.events, event] };
  }

  const event = doc.events.find((e) => e.id === op.id);
  if (event) {
    const date = (data.day && resolveDay(now.date, data.day)) || event.date;
    const payment = paymentOf(data, event.payment, date, now.date);
    const next = {
      ...event,
      title: data.title ?? event.title,
      kind: data.kind ?? event.kind,
      date,
      start: start ?? event.start,
      ...member,
      ...(data.bring && { bring: data.bring }),
      ...(payment && { payment }),
    };
    return { ...doc, events: doc.events.map((e) => (e.id === next.id ? next : e)) };
  }
  const weekly = doc.recurring.find((e) => e.id === op.id);
  if (!weekly) return null;
  const days = data.repeat_days?.length ? [...new Set(data.repeat_days)].sort() : weekly.days;
  const leaveMinutes = data.leave_minutes ?? weekly.leave_minutes;
  // A new day or time goes back to the person for one tap, as when it was first proposed: neither
  // the model nor text read from a photo moves a schedule they already confirmed.
  const moved = days.join() !== weekly.days.join() || (start ?? weekly.start) !== weekly.start || leaveMinutes !== weekly.leave_minutes;
  const next = {
    ...weekly,
    title: data.title ?? weekly.title,
    kind: data.kind ?? weekly.kind,
    days,
    start: start ?? weekly.start,
    leave_minutes: leaveMinutes,
    bring: data.bring ?? weekly.bring,
    ...member,
    ...(moved && { status: "proposed" as const }),
  };
  return { ...doc, recurring: doc.recurring.map((e) => (e.id === next.id ? next : e)) };
};

const parkingLot: Handler<Docs["parking_lot"]> = (doc, op, { at, now }) => {
  if (op.op === "archive") return removeById(doc, "ideas", op.id);
  const data = ideaData.safeParse(op.data);
  if (!data.success) return null;
  if (op.op === "add") {
    const idea = { id: uuid(), text: data.data.text, created_at: at.toISOString(), review_on: nextReview(now.date) };
    return { ideas: [...doc.ideas, idea] };
  }
  if (!doc.ideas.some((idea) => idea.id === op.id)) return null;
  return { ideas: doc.ideas.map((idea) => (idea.id === op.id ? { ...idea, text: data.data.text } : idea)) };
};

// Only low_energy; identity, consent, push and kcal fields never change from a turn.
const profileRules: Handler<Docs["profile_rules"]> = (doc, op) => {
  if (op.op !== "update") return null;
  const data = profileData.safeParse(op.data);
  return data.success ? { ...doc, low_energy: data.data.low_energy } : null;
};

function removeById<K extends string, T extends { id: string }>(doc: Record<K, T[]>, key: K, id: string | undefined) {
  const list = doc[key];
  const rest = list.filter((item) => item.id !== id);
  return rest.length < list.length ? ({ ...doc, [key]: rest } as Record<K, T[]>) : null;
}

const HANDLERS: { [K in ModelDoc]: Handler<Docs[K]> } = {
  groceries,
  household,
  family,
  followups,
  nutrition_log: nutritionLog,
  calendar_context: calendarContext,
  parking_lot: parkingLot,
  profile_rules: profileRules,
};

export type Planned = { doc: ModelDoc; ops: Op[] };

// archive deletes an item; a turn may delete at most 2, so a bad or injected answer can't wipe a list.
const MAX_ARCHIVES = 2;

// Groups the updates by document and drops the ones that can't apply anywhere (unknown doc or op).
// A capture written in several lines comes back with its line breaks, which no text field takes: they
// become spaces, so the text isn't refused.
const LINE_BREAKS = /[\p{Cc}\u2028\u2029]+/gu;
const oneLine = (value: unknown): unknown =>
  typeof value === "string" ? value.replace(LINE_BREAKS, " ").replace(/ {2,}/g, " ") : Array.isArray(value) ? value.map(oneLine) : value;
const oneLineData = (data: Record<string, unknown>) => Object.fromEntries(Object.entries(data).map(([field, value]) => [field, oneLine(value)]));

export function planUpdates(updates: readonly StateUpdate[]): { planned: Planned[]; dropped: number } {
  const byDoc = new Map<ModelDoc, Op[]>();
  let dropped = 0;
  let archives = 0;
  for (const update of updates) {
    const doc = (MODEL_DOCS as readonly string[]).includes(update.doc) ? (update.doc as ModelDoc) : null;
    const op = (OPS as readonly string[]).includes(update.op) ? (update.op as Op["op"]) : null;
    if (!doc || !op || (op !== "add" && doc !== "profile_rules" && !update.id) || (op === "archive" && ++archives > MAX_ARCHIVES)) {
      dropped++;
      continue;
    }
    byDoc.set(doc, [...(byDoc.get(doc) ?? []), { op, id: op === "add" ? undefined : update.id, words: oneLine(update.words) as string | undefined, data: oneLineData(update.data ?? {}) }]);
  }
  return { planned: [...byDoc].map(([doc, ops]) => ({ doc, ops })), dropped };
}

// Applies one document's updates to its current content (as read inside writeDoc). Returns the new
// content and how many updates applied; an update that would break the schema is skipped.
export function applyToDoc(doc: ModelDoc, current: unknown, ops: readonly Op[], ctx: ApplyContext): { content: unknown; applied: number } | "invalid" {
  const schema = DOC_SCHEMAS[doc];
  const start = current ?? (doc === "profile_rules" ? null : EMPTY[doc]);
  const valid = schema.safeParse(start);
  if (!valid.success) return "invalid";
  const handler = HANDLERS[doc] as Handler<unknown>;
  let content: unknown = valid.data;
  let applied = 0;
  for (const op of ops) {
    const next = handler(content, op, ctx);
    if (next !== null && schema.safeParse(next).success) {
      content = next;
      applied++;
    }
  }
  return { content, applied };
}
