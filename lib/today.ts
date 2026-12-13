import { cycleOf, isDue } from "./cycles";
import type { LoadedDocs } from "./memory/schema";
import { eventsOn } from "./schedule";
import { addDays, daysBetween, minutesToClock, type LocalNow } from "./time";

// The day card (USER-FLOWS I3): "Today: pick-up at 2:00 (leave 1:40) · Sofi's swimming at 5:00 (goggles
// and towel) · whites: last time was Thursday". Computed by code from memory when kooki opens, with no
// model call. At most three lines, so it reads at a glance: what's still ahead today first, then one
// thing to sort out (a fee due today or tomorrow, else the chore whose usual cycle has come round; it
// says when it was last done, never how overdue). Nothing to say → no card. In fog mode (USER-FLOWS I8)
// it's the minimum: the next thing ahead and that one thing to sort out.

export type TodayLine =
  | { kind: "event"; title: string; start: string; leave_at: string | null; member: string | null; bring: string[] }
  | { kind: "payment"; title: string; amount: number; in_days: number }
  | { kind: "chore"; name: string; last: string };

const MAX_LINES = 3;
const MAX_EVENTS = 2;
const FOG_EVENTS = 1;

export function todayCard(docs: LoadedDocs, now: LocalNow): TodayLine[] {
  const calendar = docs.calendar_context;
  const fog = docs.profile_rules?.low_energy === true;
  const nickname = (id: string | undefined) => docs.family?.members.find((member) => member.id === id)?.nickname ?? null;
  const details = (id: string) => calendar?.events.find((event) => event.id === id) ?? calendar?.recurring.find((event) => event.id === id);

  // Still ahead: not yet time to leave (or to start, when there's no trip).
  const events: TodayLine[] = eventsOn(calendar, now.date)
    .filter((event) => event.start - event.leave_minutes > now.minutes)
    .slice(0, fog ? FOG_EVENTS : MAX_EVENTS)
    .map((event) => {
      const source = details(event.id);
      return {
        kind: "event",
        title: event.title,
        start: minutesToClock(event.start),
        leave_at: event.leave_minutes > 0 ? minutesToClock(event.start - event.leave_minutes) : null,
        member: nickname(source?.member_id),
        bring: source?.bring ?? [],
      };
    });

  // Unpaid, due today or tomorrow; once the date has passed it isn't brought up (no "you're late").
  const tomorrow = addDays(now.date, 1);
  const payment = (calendar?.events ?? [])
    .flatMap((event) => (event.payment && !event.payment.paid && event.payment.due >= now.date && event.payment.due <= tomorrow ? [{ event, payment: event.payment }] : []))
    .sort((a, b) => a.payment.due.localeCompare(b.payment.due))[0];

  const chore = (docs.household?.chores ?? [])
    .map((item) => ({ item, cycle: cycleOf(item.history, now.date) }))
    .filter(({ cycle }) => isDue(cycle))
    .sort((a, b) => b.cycle.days_since! - b.cycle.avg_cycle_days! - (a.cycle.days_since! - a.cycle.avg_cycle_days!))[0];

  const extra: TodayLine | null = payment
    ? { kind: "payment", title: payment.event.title, amount: payment.payment.amount, in_days: daysBetween(now.date, payment.payment.due) }
    : chore
      ? { kind: "chore", name: chore.item.name, last: [...chore.item.history].sort().at(-1)! }
      : null;

  return [...events, ...(extra ? [extra] : [])].slice(0, MAX_LINES);
}
