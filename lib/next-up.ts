import type { LoadedDocs } from "./memory/schema";

// The "Ahora" card (USER-FLOWS I3b): when kooki opens, one thing to do from the person's memory, worked
// out by code with no model call, so the screen never opens empty when there is something to pick up.
// In order: a follow-up whose check time has come (the earliest first), the ideas that were due for a
// look, a follow-up still to send, any parked idea. A follow-up waiting for an answer comes up only once
// its time has come. In fog mode the ideas stay out: only a follow-up whose time has come.

type Followup = NonNullable<LoadedDocs["followups"]>["items"][number];

export type NextUp =
  | { kind: "followup"; topic: string; contact: string | null; status: Exclude<Followup["status"], "done">; created_at: string }
  | { kind: "ideas"; count: number }
  | null;

export function nextUp(docs: LoadedDocs, at: Date, today: string, fog = false): NextUp {
  const open = (docs.followups?.items ?? [])
    .filter((item): item is Followup & { status: Exclude<Followup["status"], "done"> } => item.status !== "done")
    .sort((a, b) => a.next_check_at.localeCompare(b.next_check_at));
  const followup = ({ topic, contact, status, created_at }: (typeof open)[number]): NextUp => ({ kind: "followup", topic, contact, status, created_at });

  const due = open.find((item) => Date.parse(item.next_check_at) <= at.getTime());
  if (due) return followup(due);
  if (fog) return null;

  const ideas = docs.parking_lot?.ideas ?? [];
  if (ideas.some((idea) => idea.review_on <= today)) return { kind: "ideas", count: ideas.length };
  const toSend = open.find((item) => item.status === "pending_send");
  if (toSend) return followup(toSend);
  return ideas.length > 0 ? { kind: "ideas", count: ideas.length } : null;
}
