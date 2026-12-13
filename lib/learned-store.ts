import type { UserBackend } from "@/lib/auth/server";
import { learn, storedLearned, type LearnEvent } from "@/lib/learning";
import { DOC_SCHEMAS, type LoadedDocs } from "@/lib/memory/schema";
import { writeDoc, type WriteResult } from "@/lib/memory/write";
import { localNow } from "@/lib/time";

// Where "Lo que aprendí de ti" meets the database. Everything is read and written as the signed-in
// person (row level security): their own events and their own learned document.

const WINDOW_MS = 30 * 86_400_000;
// Far above 30 days of the daily cap a person really reaches; a bound on one read, not a rule.
const MAX_EVENTS = 3_000;

// Works out the learned document again, at most once a day per person (computed_on, their local date).
// Returns whether it ran.
export async function refreshLearned(db: UserBackend, userId: string, docs: LoadedDocs, at: Date): Promise<boolean> {
  const today = localNow(at, docs.profile_rules?.tz ?? "UTC").date;
  if (docs.learned?.computed_on === today) return false;
  const { data, error } = await db
    .from("interaction_events")
    .select("type, hint_type, at")
    .gte("at", new Date(at.getTime() - WINDOW_MS).toISOString())
    .order("at", { ascending: false })
    .limit(MAX_EVENTS);
  if (error) throw new Error(error.code ?? "events_read_failed");
  const events = (data ?? []) as LearnEvent[];
  const result: WriteResult = await writeDoc(db, userId, "learned", (current) => {
    const stored = storedLearned(current);
    if (stored.computed_on === today) return "missing";
    const next = DOC_SCHEMAS.learned.safeParse(learn({ events, docs, learned: stored, at }));
    return next.success ? next.data : "invalid";
  });
  if (result === "failed") throw new Error("learned_write_failed");
  return result === "ok";
}
