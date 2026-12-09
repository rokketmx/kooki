import type { DocData } from "./memory/schema";
import { clockToMinutes, type LocalNow } from "./time";

// Today's agenda from calendar_context: one-off events dated today plus the recurring ones for
// today's weekday (only confirmed ones: a "proposed" recurring event waits for the person's tap).

export type TodayEvent = { id: string; title: string; start: number; leave_minutes: number; recurring: boolean };

export function todayEvents(calendar: DocData["calendar_context"] | undefined, now: LocalNow): TodayEvent[] {
  if (!calendar) return [];
  const oneOff = calendar.events.flatMap((event) =>
    event.date === now.date && event.start
      ? [{ id: event.id, title: event.title, start: clockToMinutes(event.start), leave_minutes: 0, recurring: false }]
      : [],
  );
  const recurring = calendar.recurring
    .filter((event) => event.status !== "proposed" && event.days.includes(now.weekday))
    .map((event) => ({
      id: event.id,
      title: event.title,
      start: clockToMinutes(event.start),
      leave_minutes: event.leave_minutes,
      recurring: true,
    }));
  return [...oneOff, ...recurring].sort((a, b) => a.start - b.start);
}

// The next thing today the person still has to get ready for (counting the time to leave).
export function nextEvent(events: readonly TodayEvent[], now: LocalNow): TodayEvent | null {
  return events.find((event) => event.start - event.leave_minutes > now.minutes) ?? null;
}

// Free minutes before the next thing today, or until midnight; capped at 4 h, since past that
// "free time" stops meaning much for one next step.
export const MAX_FREE_MINUTES = 240;

export function freeMinutes(events: readonly TodayEvent[], now: LocalNow): number {
  const next = nextEvent(events, now);
  const until = next ? next.start - next.leave_minutes : 24 * 60;
  return Math.max(0, Math.min(until - now.minutes, MAX_FREE_MINUTES));
}
