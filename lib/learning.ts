import { HINT_TYPES, type HintType } from "./hint-types";
import { DOC_SCHEMAS, MEAL_SLOTS, type DocData, type LoadedDocs } from "./memory/schema";
import { daysBetween, localNow, minutesToClock } from "./time";

// "Lo que aprendí de ti" (ARCHITECTURE §12). The code learns, with counts and medians, from the kind and
// time of past interactions (interaction_events, never content) and from when follow-ups got answered;
// the model never sees it. What changes something on screen is only proposed, and applies with the
// person's "Yes". No browser APIs beyond crypto and no database: the demo runs it on its seed too.

export type EventType =
  | "app_open"
  | "capture"
  | "hint_shown"
  | "hint_accepted"
  | "hint_dismissed"
  | "breakdown_requested"
  | "breakdown_first_step_only"
  | "meal_logged"
  | "push_opened"
  | "learned_accepted"
  | "learned_rejected";
export type LearnEvent = { type: EventType; hint_type: string | null; at: string };

export type Learned = DocData["learned"];
export type LearnedItem = Learned["items"][number];
export type LearnedKey = LearnedItem["key"];
type ValueOf<K extends LearnedKey> = NonNullable<Extract<LearnedItem, { key: K }>["value"]>;
type Result<K extends LearnedKey> = { value: ValueOf<K>; evidence: Record<string, number> } | null;

const DAY_MS = 86_400_000;
// Minimum evidence: 5 events spread over at least 7 days. Before that nothing is proposed.
const MIN_EVENTS = 5;
const MIN_SPAN_DAYS = 7;
// What interaction_events keeps (lib/events.ts), and the shorter window for the hour of the day.
const WINDOW_DAYS = 30;
const PUSH_WINDOW_DAYS = 14;
// A forgotten learning isn't worked out again for 14 days.
const FORGET_DAYS = 14;
// The default and the shorter step of "Hazlo más pequeño" (lib/breakdown.ts).
export const SHORT_STEP_MINUTES = 3;
const FIRST_STEP_SHARE = 0.5;
// Three "Not now" in a row for one kind of question: it goes last.
const DISMISS_STREAK = 3;
// Meals: where each slot of the day starts (local minutes), and the rounding of the usual time.
const SLOT_START: Record<(typeof MEAL_SLOTS)[number], number> = { breakfast: 5 * 60, lunch: 11 * 60, dinner: 17 * 60 };
const SLOT_END = 23 * 60;
const MEAL_ROUND = 15;
// Follow-ups: answers per contact before its own rhythm is used, and at most this many contacts.
const MIN_PER_CONTACT = 3;
const MAX_CONTACTS = 8;

// What changes something visible waits for a "Yes"; the order of hints and the wait per contact apply
// at once, and can still be seen and forgotten in "Mi memoria".
const PROPOSED: ReadonlySet<LearnedKey> = new Set(["push_hour", "step_minutes", "meal_times"]);

type Dated = { date: string; minutes: number };

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function enough(dates: readonly string[]): boolean {
  if (dates.length < MIN_EVENTS) return false;
  const sorted = [...dates].sort();
  return daysBetween(sorted[0], sorted.at(-1)!) + 1 >= MIN_SPAN_DAYS;
}

const distinctDays = (dates: readonly string[]) => new Set(dates).size;

function pushHour(events: readonly (LearnEvent & Dated)[], docs: LoadedDocs, at: Date): Result<"push_hour"> {
  const profile = docs.profile_rules;
  // Without the daily push it would change nothing, so it isn't proposed.
  if (!profile?.push_enabled) return null;
  const cutoff = at.getTime() - PUSH_WINDOW_DAYS * DAY_MS;
  const opens = events.filter((e) => (e.type === "app_open" || e.type === "capture") && Date.parse(e.at) >= cutoff);
  if (!enough(opens.map((e) => e.date))) return null;
  const hour = Math.floor(median(opens.map((e) => e.minutes)) / 60);
  if (hour === profile.push_hour) return null;
  return { value: hour, evidence: { events: opens.length, days: distinctDays(opens.map((e) => e.date)), median_hour: hour } };
}

// (taken up + 1) / (shown + 2) per kind of hint. A "taken up" or "not now" the browser reported counts
// only after a hint of that kind was really shown.
function hintWeights(events: readonly (LearnEvent & Dated)[]): Result<"hint_weights"> {
  const shown = events.filter((e) => e.type === "hint_shown");
  if (!enough(shown.map((e) => e.date))) return null;
  const stats = new Map<HintType, { shown: number; open: number; accepted: number; dismissed: number; streak: number }>();
  for (const event of events) {
    const type = (HINT_TYPES as readonly string[]).includes(event.hint_type ?? "") ? (event.hint_type as HintType) : null;
    if (!type) continue;
    const s = stats.get(type) ?? { shown: 0, open: 0, accepted: 0, dismissed: 0, streak: 0 };
    stats.set(type, s);
    if (event.type === "hint_shown") {
      s.shown++;
      s.open++;
    } else if ((event.type === "hint_accepted" || event.type === "hint_dismissed") && s.open > 0) {
      s.open--;
      if (event.type === "hint_accepted") {
        s.accepted++;
        s.streak = 0;
      } else {
        s.dismissed++;
        s.streak++;
      }
    }
  }
  const value: Partial<Record<HintType, number>> = {};
  let accepted = 0;
  let dismissed = 0;
  for (const [type, s] of stats) {
    if (s.shown === 0) continue;
    value[type] = s.streak >= DISMISS_STREAK ? 0 : Math.round(((s.accepted + 1) / (s.shown + 2)) * 100) / 100;
    accepted += s.accepted;
    dismissed += s.dismissed;
  }
  return { value, evidence: { shown: shown.length, accepted, dismissed } };
}

// Shorter steps when at least half of the breakdowns stopped at the first step.
function stepMinutes(events: readonly (LearnEvent & Dated)[]): Result<"step_minutes"> {
  const requested = events.filter((e) => e.type === "breakdown_requested");
  if (!enough(requested.map((e) => e.date))) return null;
  const firstOnly = Math.min(events.filter((e) => e.type === "breakdown_first_step_only").length, requested.length);
  if (firstOnly / requested.length < FIRST_STEP_SHARE) return null;
  return {
    value: SHORT_STEP_MINUTES,
    evidence: { requested: requested.length, first_step_only: firstOnly, days: distinctDays(requested.map((e) => e.date)) },
  };
}

export function slotOf(minutes: number): (typeof MEAL_SLOTS)[number] | null {
  if (minutes < SLOT_START.breakfast || minutes >= SLOT_END) return null;
  if (minutes < SLOT_START.lunch) return "breakfast";
  return minutes < SLOT_START.dinner ? "lunch" : "dinner";
}

// The usual time of each meal of the day, from when meals were logged.
function mealTimes(events: readonly (LearnEvent & Dated)[]): Result<"meal_times"> {
  const meals = events.filter((e) => e.type === "meal_logged");
  const value: Partial<Record<(typeof MEAL_SLOTS)[number], string>> = {};
  const used: Dated[] = [];
  for (const slot of MEAL_SLOTS) {
    const inSlot = meals.filter((e) => slotOf(e.minutes) === slot);
    if (!enough(inSlot.map((e) => e.date))) continue;
    value[slot] = minutesToClock(Math.round(median(inSlot.map((e) => e.minutes)) / MEAL_ROUND) * MEAL_ROUND);
    used.push(...inSlot);
  }
  if (used.length === 0) return null;
  return { value, evidence: { meals: used.length, days: distinctDays(used.map((e) => e.date)) } };
}

const contactKey = (contact: string) => contact.trim().toLocaleLowerCase();

// How long each contact usually takes to answer: the median hours from noting a follow-up to marking it
// done, for contacts with a few answers. Read from the person's own follow-ups, not from events.
function followupHours(docs: LoadedDocs, tz: string, since: number): Result<"followup_hours"> {
  const done = (docs.followups?.items ?? []).filter(
    (item) => item.status === "done" && item.done_at && item.contact && Date.parse(item.done_at) >= since,
  );
  if (!enough(done.map((item) => localNow(new Date(item.done_at!), tz).date))) return null;
  const byContact = new Map<string, { name: string; hours: number[] }>();
  for (const item of done) {
    const key = contactKey(item.contact!);
    const entry = byContact.get(key) ?? { name: item.contact!, hours: [] };
    entry.hours.push((Date.parse(item.done_at!) - Date.parse(item.created_at)) / 3_600_000);
    byContact.set(key, entry);
  }
  const rhythms = [...byContact.values()]
    .filter((entry) => entry.hours.length >= MIN_PER_CONTACT)
    .sort((a, b) => b.hours.length - a.hours.length)
    .slice(0, MAX_CONTACTS);
  if (rhythms.length === 0) return null;
  const value = Object.fromEntries(rhythms.map((entry) => [entry.name, Math.min(336, Math.max(1, Math.round(median(entry.hours))))]));
  return { value, evidence: { followups: done.length, contacts: rhythms.length } };
}

type Input = {
  events: readonly LearnEvent[];
  docs: LoadedDocs;
  learned: Learned | undefined;
  at: Date;
  // The id of a new learning: random unless the caller needs the same ones every time (the demo seeds
  // itself from several places at once, and they must agree).
  newId?: (key: LearnedKey) => string;
};

// The learned document after one run. Each key is worked out from what came after its reset, if any.
// A forgotten one waits 14 days; an accepted one keeps its value; a proposal follows the evidence (and
// goes away without it); what applies at once is kept up to date.
export function learn({ events, docs, learned, at, newId = () => crypto.randomUUID() }: Input): Learned {
  const tz = docs.profile_rules?.tz ?? "UTC";
  const windowStart = at.getTime() - WINDOW_DAYS * DAY_MS;
  const dated = events
    .filter((e) => Date.parse(e.at) >= windowStart && Date.parse(e.at) <= at.getTime())
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .map((e) => ({ ...e, ...localNow(new Date(e.at), tz) }));
  const current = learned?.items ?? [];
  const stamp = at.toISOString();

  const compute = (key: LearnedKey, since: number): Result<LearnedKey> => {
    const after = dated.filter((e) => Date.parse(e.at) >= since);
    switch (key) {
      case "push_hour":
        return pushHour(after, docs, at);
      case "hint_weights":
        return hintWeights(after);
      case "step_minutes":
        return stepMinutes(after);
      case "meal_times":
        return mealTimes(after);
      case "followup_hours":
        return followupHours(docs, tz, Math.max(since, windowStart));
    }
  };

  const keys: LearnedKey[] = ["push_hour", "hint_weights", "step_minutes", "meal_times", "followup_hours"];
  const items = keys.flatMap((key): LearnedItem[] => {
    const existing = current.find((item) => item.key === key);
    if (existing?.status === "active" && PROPOSED.has(key)) return [existing];
    const resetAt = existing?.since ? Date.parse(existing.since) : 0;
    if (existing?.status === "forgotten" && !existing.since) {
      const forgottenAt = existing.updated_at ? Date.parse(existing.updated_at) : 0;
      if (at.getTime() - forgottenAt < FORGET_DAYS * DAY_MS) return [existing];
    }
    const result = compute(key, resetAt);
    if (!result) {
      // A proposal without its evidence any more goes away; anything else stays as it is.
      return existing && existing.status !== "proposed" ? [existing] : [];
    }
    const status = PROPOSED.has(key) ? "proposed" : "active";
    const same =
      existing?.status === status && JSON.stringify(existing.value) === JSON.stringify(result.value);
    return [
      {
        id: existing?.id ?? newId(key),
        key,
        value: result.value,
        status,
        evidence: result.evidence,
        updated_at: same && existing?.updated_at ? existing.updated_at : stamp,
        ...(existing?.since && { since: existing.since }),
      } as LearnedItem,
    ];
  });
  return { items, computed_on: localNow(at, tz).date };
}

// The stored document, or an empty one when it's missing or doesn't fit (written by hand through the
// Data API, or changed in the demo's browser storage): learning starts over rather than failing.
export function storedLearned(content: unknown): Learned {
  const parsed = DOC_SCHEMAS.learned.safeParse(content ?? { items: [] });
  return parsed.success ? parsed.data : { items: [] };
}

// The person's answer to one learning, from "Mi memoria" or the proposal card. null when there is no such
// item or the answer doesn't apply to it (only a proposal can be accepted).
export type LearnedAction = "accept" | "forget" | "reset";
export function answerLearned(learned: Learned, id: string, action: LearnedAction, at: Date): Learned | null {
  const item = learned.items.find((i) => i.id === id);
  if (!item) return null;
  const stamp = at.toISOString();
  let next: LearnedItem;
  if (action === "accept") {
    if (item.status !== "proposed") return null;
    next = { ...item, status: "active", updated_at: stamp };
  } else {
    // Forgetting drops the value and its evidence. A reset also learns only from what comes after it.
    const { since, ...rest } = item;
    next = {
      ...rest,
      status: "forgotten",
      value: null,
      evidence: {},
      updated_at: stamp,
      ...(action === "reset" ? { since: stamp } : since && { since }),
    } as LearnedItem;
  }
  return { ...learned, items: learned.items.map((i) => (i.id === id ? next : i)) };
}

// The value of a learning the person has in use, or null.
export function activeValue<K extends LearnedKey>(learned: Learned | undefined, key: K): ValueOf<K> | null {
  const item = learned?.items.find((i) => i.key === key && i.status === "active");
  return (item?.value as ValueOf<K> | null | undefined) ?? null;
}

// The proposal to bring up on the main screen: one at a time.
export function proposalOf(learned: Learned | undefined): LearnedItem | null {
  return learned?.items.find((item) => item.status === "proposed" && item.value !== null) ?? null;
}

// The learned hours for a follow-up's contact (lib/memory/apply.ts), if any.
export function followupHoursFor(learned: Learned | undefined): (contact: string | null) => number | undefined {
  const rhythms = activeValue(learned, "followup_hours") ?? {};
  const byKey = new Map(Object.entries(rhythms).map(([name, hours]) => [contactKey(name), hours]));
  return (contact) => (contact ? byKey.get(contactKey(contact)) : undefined);
}
