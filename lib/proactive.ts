import { findClashes } from "./clashes";
import type { HintType } from "./hint-types";
import { activeValue, slotOf } from "./learning";
import { cycleOf, isDue } from "./cycles";
import type { MemoryDoc } from "./memory/docs";
import type { LoadedDocs } from "./memory/schema";
import { freeMinutes, nextEvent, todayEvents } from "./schedule";
import { addDays, clockToMinutes, daysBetween, localNow, minutesToClock, type LocalNow } from "./time";

// Proactive hints (kooki-memoria): code decides what is worth bringing up and why; the model only
// picks one hint_id and words the question. The UI builds "Why are you asking me this?" from
// `evidence`, never from model text.

export type Evidence = { doc: MemoryDoc; id?: string; fields: Record<string, string | number> };
export type Hint = { id: string; type: HintType; evidence: Evidence[] };
export type TurnContext = {
  now: LocalNow;
  hints: Hint[];
  free_minutes_until_next_event: number;
};

// Most urgent first; at most 2 per type and 6 in all, so the prompt stays small. The ones tied to a time
// always lead; the rest follow what the person takes up most (learned hint_weights, ARCHITECTURE §12).
const TIMED: readonly HintType[] = ["meal_gap", "schedule_clash", "payment_due", "school_prep"];
const FLEXIBLE: readonly HintType[] = ["followup_due", "restock", "chore_due", "idea_review"];
// (0 + 1) / (0 + 2): a kind with no answers yet.
const NO_WEIGHT = 0.5;
const FOG_ORDER: readonly HintType[] = ["meal_gap"];
const PER_TYPE = 2;
const MAX_HINTS = 6;

// "Did you eat?" only while the person is likely awake, and "eat before you go" only for an event
// in the next 2 h.
const LATEST_MEAL_HINT = 22 * 60;
const EAT_BEFORE_WINDOW = 120;
const MIN_HOURS_FOR_EAT_BEFORE = 2;
// With learned meal times in use: "did you eat?" an hour after the usual time, if that meal isn't in.
const PAST_USUAL_MEAL = 60;

type Candidate = { type: HintType; weight: number; evidence: Evidence[] };

function restock(docs: LoadedDocs, today: string): Candidate[] {
  return (docs.groceries?.items ?? []).flatMap((item) => {
    if (item.status === "on_list") return [];
    const cycle = cycleOf(item.purchases, today);
    if (!isDue(cycle)) return [];
    const fields = {
      name: item.name,
      last_purchase_days_ago: cycle.days_since!,
      avg_cycle_days: cycle.avg_cycle_days!,
    };
    return [{ type: "restock", weight: cycle.days_since! - cycle.avg_cycle_days!, evidence: [{ doc: "groceries", id: item.id, fields }] }];
  });
}

function choreDue(docs: LoadedDocs, today: string): Candidate[] {
  return (docs.household?.chores ?? []).flatMap((chore) => {
    const cycle = cycleOf(chore.history, today);
    if (!isDue(cycle)) return [];
    const fields = { name: chore.name, days_since_last: cycle.days_since!, avg_cycle_days: cycle.avg_cycle_days! };
    return [{ type: "chore_due", weight: cycle.days_since! - cycle.avg_cycle_days!, evidence: [{ doc: "household", id: chore.id, fields }] }];
  });
}

function followupDue(docs: LoadedDocs, at: Date): Candidate[] {
  return (docs.followups?.items ?? []).flatMap((item) => {
    if (item.status === "done" || Date.parse(item.next_check_at) > at.getTime()) return [];
    const hours = Math.floor((at.getTime() - Date.parse(item.created_at)) / 3_600_000);
    const fields = { topic: item.topic, status: item.status, hours_since_created: hours };
    return [{ type: "followup_due", weight: hours, evidence: [{ doc: "followups", id: item.id, fields }] }];
  });
}

function ideaReview(docs: LoadedDocs, today: string): Candidate[] {
  return (docs.parking_lot?.ideas ?? []).flatMap((idea) => {
    if (idea.review_on > today) return [];
    const parked = daysBetween(idea.created_at.slice(0, 10), today);
    return [{ type: "idea_review", weight: parked, evidence: [{ doc: "parking_lot", id: idea.id, fields: { days_parked: parked } }] }];
  });
}

// A fee still unpaid, the day before it's due and on the day itself. Once the date has passed it isn't
// brought up again: no "you're late".
function paymentDue(docs: LoadedDocs, today: string): Candidate[] {
  return (docs.calendar_context?.events ?? []).flatMap((event) => {
    const payment = event.payment;
    if (!payment || payment.paid) return [];
    const dueInDays = daysBetween(today, payment.due);
    if (dueInDays < 0 || dueInDays > 1) return [];
    const fields = { title: event.title, amount: payment.amount, due_in_days: dueInDays };
    return [{ type: "payment_due", weight: -dueInDays, evidence: [{ doc: "calendar_context", id: event.id, fields }] }];
  });
}

// What to get ready for tomorrow's one-off event (a school festival). Weekly events and their things
// to bring belong to the day card, not to a hint every week.
function schoolPrep(docs: LoadedDocs, today: string): Candidate[] {
  const tomorrow = addDays(today, 1);
  return (docs.calendar_context?.events ?? []).flatMap((event) => {
    if (event.date !== tomorrow || !event.bring?.length) return [];
    const fields = { title: event.title, bring: event.bring.join(", ") };
    return [{ type: "school_prep", weight: event.bring.length, evidence: [{ doc: "calendar_context", id: event.id, fields }] }];
  });
}

// Two commitments in the coming week that can't both happen (lib/clashes.ts), the nearest first.
function scheduleClash(docs: LoadedDocs, now: LocalNow): Candidate[] {
  return findClashes(docs.calendar_context, now).map((clash) => ({
    type: "schedule_clash",
    weight: -clash.in_days,
    evidence: [clash.first, clash.second].map(({ id, ...fields }) => ({
      doc: "calendar_context" as const,
      id,
      fields: { ...fields, in_days: clash.in_days },
    })),
  }));
}

// Minutes since the last meal logged today or yesterday; null when nothing was logged (no data,
// no nagging).
function minutesSinceLastMeal(docs: LoadedDocs, now: LocalNow): number | null {
  const days = docs.nutrition_log?.days ?? {};
  for (const [date, offset] of [[now.date, 0], [addDays(now.date, -1), 1440]] as const) {
    const times = (days[date]?.meals ?? []).map((meal) => clockToMinutes(meal.time)).filter((t) => offset > 0 || t <= now.minutes);
    if (times.length > 0) return now.minutes + offset - Math.max(...times);
  }
  return null;
}

// The usual time of the meal of this part of the day (learned meal_times the person accepted) when it's
// over an hour past and nothing was logged in that part of the day yet.
function missedUsualMeal(docs: LoadedDocs, now: LocalNow): string | null {
  const times = activeValue(docs.learned, "meal_times");
  const slot = slotOf(now.minutes);
  const usual = slot ? times?.[slot] : undefined;
  if (!slot || !usual || now.minutes < clockToMinutes(usual) + PAST_USUAL_MEAL) return null;
  const today = docs.nutrition_log?.days?.[now.date]?.meals ?? [];
  const logged = today.some((meal) => slotOf(clockToMinutes(meal.time)) === slot && clockToMinutes(meal.time) <= now.minutes);
  return logged ? null : usual;
}

function mealGap(docs: LoadedDocs, now: LocalNow): Candidate[] {
  const profile = docs.profile_rules;
  if (!profile) return [];
  const dayStart = (profile.day_start_hour ?? 8) * 60;
  if (now.minutes < dayStart || now.minutes >= LATEST_MEAL_HINT) return [];
  const since = minutesSinceLastMeal(docs, now);
  if (since === null) return [];

  const gap = profile.meal_gap_hours * 60;
  const next = nextEvent(todayEvents(docs.calendar_context, now), now);
  const leaveIn = next ? next.start - next.leave_minutes - now.minutes : null;
  const eatBefore =
    next !== null && leaveIn !== null && leaveIn <= EAT_BEFORE_WINDOW && since >= MIN_HOURS_FOR_EAT_BEFORE * 60 && since + leaveIn >= gap;
  const usual = missedUsualMeal(docs, now);
  if (since < gap && !eatBefore && !usual) return [];

  const evidence: Evidence[] = [
    { doc: "nutrition_log", fields: { hours_since_last_meal: Math.floor(since / 60), meal_gap_hours: profile.meal_gap_hours } },
  ];
  if (usual) evidence.push({ doc: "learned", fields: { usual_meal: usual } });
  if (next) evidence.push({ doc: "calendar_context", id: next.id, fields: { title: next.title, start: minutesToClock(next.start) } });
  return [{ type: "meal_gap", weight: since, evidence }];
}

// The flexible kinds, the most taken up first; three "Not now" in a row put a kind last (weight 0).
function orderFor(docs: LoadedDocs): readonly HintType[] {
  const weights = activeValue(docs.learned, "hint_weights");
  if (!weights) return [...TIMED, ...FLEXIBLE];
  const weight = (type: HintType) => weights[type] ?? NO_WEIGHT;
  return [...TIMED, ...[...FLEXIBLE].sort((a, b) => weight(b) - weight(a))];
}

export function turnContext(docs: LoadedDocs, at: Date): TurnContext {
  const now = localNow(at, docs.profile_rules?.tz ?? "UTC");
  const candidates = [
    ...mealGap(docs, now),
    ...scheduleClash(docs, now),
    ...paymentDue(docs, now.date),
    ...schoolPrep(docs, now.date),
    ...followupDue(docs, at),
    ...restock(docs, now.date),
    ...choreDue(docs, now.date),
    ...ideaReview(docs, now.date),
  ];
  // Fog mode (USER-FLOWS I8): no questions but "did you eat?".
  const fog = docs.profile_rules?.low_energy === true;
  const picked = (fog ? FOG_ORDER : orderFor(docs)).flatMap((type) =>
    candidates
      .filter((candidate) => candidate.type === type)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, PER_TYPE),
  ).slice(0, MAX_HINTS);
  return {
    now,
    hints: picked.map(({ type, evidence }, index) => ({ id: `h${index + 1}`, type, evidence })),
    free_minutes_until_next_event: freeMinutes(todayEvents(docs.calendar_context, now), now),
  };
}
