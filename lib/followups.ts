import type { DocData } from "./memory/schema";
import { localNow } from "./time";

// The "Ahora" card closes a follow-up in one tap (USER-FLOWS I3b), without a capture or the model.
// "Ya lo hice" marks it done (done_at is what followup_hours learns from); "Mañana" brings it back
// tomorrow at the hour the person starts the day (8 if they skipped that card).
export const FOLLOWUP_ACTIONS = ["done", "tomorrow"] as const;
export type FollowupAction = (typeof FOLLOWUP_ACTIONS)[number];

const DEFAULT_DAY_START = 8;

export function settleFollowup(
  doc: DocData["followups"],
  id: string,
  action: FollowupAction,
  at: Date,
  timeZone: string,
  dayStartHour: number | null,
): DocData["followups"] | null {
  const item = doc.items.find((candidate) => candidate.id === id && candidate.status !== "done");
  if (!item) return null;
  const minute = Math.floor(at.getTime() / 60_000) * 60_000;
  // A day from now on the clock, then corrected by what the local clock reads there, so a change of
  // daylight saving time in between still lands on the hour.
  const target = (dayStartHour ?? DEFAULT_DAY_START) * 60;
  const guess = minute + (24 * 60 - localNow(at, timeZone).minutes + target) * 60_000;
  const tomorrow = guess - (localNow(new Date(guess), timeZone).minutes - target) * 60_000;
  const settled =
    action === "done"
      ? { ...item, status: "done" as const, done_at: new Date(minute).toISOString() }
      : { ...item, next_check_at: new Date(tomorrow).toISOString() };
  return { items: doc.items.map((candidate) => (candidate.id === id ? settled : candidate)) };
}
