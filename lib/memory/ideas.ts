import { addDays, nextWeekday } from "@/lib/time";
import type { DocData } from "./schema";

// "Revisar ideas" (USER-FLOWS D): the parked ideas one at a time, to pick one to start with.
// Plain rules, no model: which ideas a round shows, and when one comes back.

type Idea = DocData["parking_lot"]["ideas"][number];
export type IdeaAction = "start" | "later" | "archive";
export const IDEA_ACTIONS = ["start", "later", "archive"] as const satisfies readonly IdeaAction[];

const SATURDAY = 6;
// Enough to choose from, few enough to finish.
const ROUND = 5;

// An idea is looked at again on the next Saturday after today, when it's parked and when the person
// leaves it for later.
export function nextReview(today: string): string {
  return nextWeekday(addDays(today, 1), SATURDAY);
}

// The ideas whose day to look at them came first (oldest first), then the newest: right after a
// capture, what was just parked.
export function reviewRound(ideas: readonly Idea[], today: string): Idea[] {
  const due = ideas.filter((idea) => idea.review_on <= today).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const rest = ideas.filter((idea) => idea.review_on > today).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return [...due, ...rest].slice(0, ROUND);
}

// "Empezar con esta" and "Después": the idea stays parked and comes back on Saturday. Null if it's gone.
export function postpone(doc: DocData["parking_lot"], id: string, today: string): DocData["parking_lot"] | null {
  if (!doc.ideas.some((idea) => idea.id === id)) return null;
  const review_on = nextReview(today);
  return { ideas: doc.ideas.map((idea) => (idea.id === id ? { ...idea, review_on } : idea)) };
}

// An idea as a next action for "Hazlo más pequeño", which takes at most 120 characters: longer ones are
// cut between words.
const TITLE_MAX = 120;
export function ideaTitle(text: string): string {
  if (text.length <= TITLE_MAX) return text;
  const cut = text.slice(0, TITLE_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > TITLE_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
