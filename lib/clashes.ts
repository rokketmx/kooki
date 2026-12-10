import type { DocData } from "./memory/schema";
import { eventsOn, type DayEvent } from "./schedule";
import { addDays, minutesToClock, type LocalNow } from "./time";

// Two things the person can't do at once in the coming week (USER-FLOWS I6): "Your 1:30 meeting
// clashes with Mateo's 1:00 pickup." Memory keeps only start times, so each commitment takes an
// estimated block: the time to leave before it, how long that kind of thing usually lasts, and the
// time to come back. The "Why?" shows the real times the estimate came from.

type Kind = DayEvent["kind"];
const MINUTES_BY_KIND: Record<Kind, number> = { meeting: 60, school: 30, activity: 60, meal: 45, social: 90, other: 30 };
const HORIZON_DAYS = 7;

// from/until: the estimated block, so "Why?" can say "takes you from about 12:40 to 13:50".
type ClashSlot = { id: string; title: string; start: string; from: string; until: string };
export type Clash = { date: string; in_days: number; first: ClashSlot; second: ClashSlot };

function block(event: DayEvent): [number, number] {
  return [event.start - event.leave_minutes, event.start + MINUTES_BY_KIND[event.kind] + event.leave_minutes];
}

function slot(event: DayEvent): ClashSlot {
  const [from, until] = block(event);
  return { id: event.id, title: event.title, start: minutesToClock(event.start), from: minutesToClock(from), until: minutesToClock(until) };
}

// From now until a week ahead, earliest first. At least one of the two has to be a one-off event: the
// weekly routine is something the person already confirmed and lives with (two children leaving
// school at the same time is one trip, not a clash). What already started today is left out.
export function findClashes(calendar: DocData["calendar_context"] | undefined, now: LocalNow): Clash[] {
  const clashes: Clash[] = [];
  for (let in_days = 0; in_days < HORIZON_DAYS; in_days++) {
    const date = addDays(now.date, in_days);
    const events = eventsOn(calendar, date).filter((event) => in_days > 0 || block(event)[0] > now.minutes);
    events.forEach((first, i) => {
      for (const second of events.slice(i + 1)) {
        if (first.recurring && second.recurring) continue;
        const [aFrom, aUntil] = block(first);
        const [bFrom, bUntil] = block(second);
        if (aFrom < bUntil && bFrom < aUntil) clashes.push({ date, in_days, first: slot(first), second: slot(second) });
      }
    });
  }
  return clashes;
}

// The same pair, whichever order it comes in.
export function clashKey(clash: Clash): string {
  return [clash.first.id, clash.second.id].sort().join("|");
}
