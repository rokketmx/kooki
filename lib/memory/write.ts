import type { UserBackend } from "@/lib/auth/server";

type Json = Record<string, unknown>;
type MemoryDoc = "profile_rules";

export type WriteResult = "ok" | "conflict" | "failed";

const UNIQUE_VIOLATION = "23505";

// One attempt: read the row, then insert it or update it only if nobody changed it in between.
async function attempt(
  db: UserBackend,
  userId: string,
  doc: MemoryDoc,
  build: (current: Json | null) => Json,
): Promise<WriteResult> {
  const read = await db
    .from("memory_docs")
    .select("content, version")
    .eq("user_id", userId)
    .eq("doc", doc)
    .maybeSingle();
  if (read.error) return "failed";

  if (!read.data) {
    const { error } = await db.from("memory_docs").insert({ doc, content: build(null) });
    if (!error) return "ok";
    return error.code === UNIQUE_VIOLATION ? "conflict" : "failed";
  }

  const { version, content } = read.data as { version: number; content: Json };
  const { data, error } = await db
    .from("memory_docs")
    .update({ content: build(content), version: version + 1, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("doc", doc)
    .eq("version", version)
    .select("version");
  if (error) return "failed";
  return data.length === 1 ? "ok" : "conflict";
}

// Atomic write of one memory document as the signed-in user (ARCHITECTURE §3): on a version clash it
// reads again and retries once; a second clash is reported as "conflict" (the route answers 409).
export async function writeDoc(
  db: UserBackend,
  userId: string,
  doc: MemoryDoc,
  build: (current: Json | null) => Json,
): Promise<WriteResult> {
  const first = await attempt(db, userId, doc, build);
  return first === "conflict" ? attempt(db, userId, doc, build) : first;
}
