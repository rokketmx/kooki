// The kinds of proactive hint (lib/proactive.ts), on their own so the memory schema and the learning
// code can name them without importing the hint logic.
export const HINT_TYPES = ["restock", "followup_due", "meal_gap", "idea_review", "chore_due", "school_prep", "payment_due", "schedule_clash"] as const;
export type HintType = (typeof HINT_TYPES)[number];
