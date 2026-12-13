import type { DocData } from "./memory/schema";

// Reinicio sin culpa (SPEC, USER-FLOWS D6): after some days away, kooki opens with "Shall we start today
// with just one thing?" and, without asking, files in Archived the follow-ups whose check came round
// long ago, so nothing old greets the person. One tap in "Mi memoria" brings any of them back. No red,
// no count of days.

const DAY_MS = 86_400_000;
const AWAY_DAYS = 3;
// How long past its check a follow-up waits before a restart files it away.
const STALE_DAYS = 3;

// Away: memory exists and no document changed in AWAY_DAYS days.
export function isAway(updatedAt: readonly string[], at: Date): boolean {
  const times = updatedAt.map(Date.parse).filter(Number.isFinite);
  if (times.length === 0) return false;
  return at.getTime() - Math.max(...times) >= AWAY_DAYS * DAY_MS;
}

// The open follow-ups whose check came round more than STALE_DAYS days ago.
export function staleFollowups(followups: DocData["followups"] | undefined, at: Date): string[] {
  const cutoff = at.getTime() - STALE_DAYS * DAY_MS;
  return (followups?.items ?? []).filter((item) => item.status !== "done" && Date.parse(item.next_check_at) < cutoff).map((item) => item.id);
}
