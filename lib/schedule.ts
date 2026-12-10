import type { DocData } from "./memory/schema";
import { clockToMinutes, weekdayOf, type LocalNow } from "./time";

// A day's agenda from calendar_context: one-off events dated that day plus the recurring ones for its
// weekday (only confirmed ones: a "proposed" recurring event waits for the person's tap).

type Kind = DocData["calendar_context"]["events"][number]["kind"];
export type DayEvent = { id: string; title: string; kind: Kind; start: number; leave_minutes: number; recurring: boolean };

export function eventsOn(calendar: DocData["calendar_context"] | undefined, date: string): DayEvent[] {
  if (!calendar) return [];
  const weekday = weekdayOf(date);
  const oneOff = calendar.events.flatMap((event) =>
    event.date === date && event.start
      ? [{ id: event.id, title: event.title, kind: event.kind, start: clockToMinutes(event.start), leave_minutes: 0, recurring: false }]
      : [],
  );
  const recurring = calendar.recurring
    .filter((event) => event.status !== "proposed" && event.days.includes(weekday))
    .map((event) => ({
      id: event.id,
      title: event.title,
      kind: event.kind,
      start: clockToMinutes(event.start),
      leave_minutes: event.leave_minutes,
      recurring: true,
    }));
  return [...oneOff, ...recurring].sort((a, b) => a.start - b.start);
}

export function todayEvents(calendar: DocData["calendar_context"] | undefined, now: LocalNow): DayEvent[] {
  return eventsOn(calendar, now.date);
}

// The next thing today the person still has to get ready for (counting the time to leave).
export function nextEvent(events: readonly DayEvent[], now: LocalNow): DayEvent | null {
  return events.find((event) => event.start - event.leave_minutes > now.minutes) ?? null;
}

// Free minutes before the next thing today, or until midnight; capped at 4 h, since past that
// "free time" stops meaning much for one next step.
export const MAX_FREE_MINUTES = 240;

export function freeMinutes(events: readonly DayEvent[], now: LocalNow): number {
  const next = nextEvent(events, now);
  const until = next ? next.start - next.leave_minutes : 24 * 60;
  return Math.max(0, Math.min(until - now.minutes, MAX_FREE_MINUTES));
}
