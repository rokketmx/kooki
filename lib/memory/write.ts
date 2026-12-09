import type { UserBackend } from "@/lib/auth/server";
import type { MemoryDoc } from "./docs";

type Json = Record<string, unknown>;

// "missing": the build found nothing to change (no document, or no item with that id).
// "invalid": the result doesn't fit the document's schema or its size limit.
export type WriteResult = "ok" | "conflict" | "failed" | "missing" | "invalid";
export type Build = (current: Json | null) => Json | "missing" | "invalid";

const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";

function writeError(code: string | undefined): WriteResult {
  if (code === UNIQUE_VIOLATION) return "conflict";
  return code === CHECK_VIOLATION ? "invalid" : "failed";
}

// One attempt: read the row, then insert it or update it only if nobody changed it in between.
async function attempt(db: UserBackend, userId: string, doc: MemoryDoc, build: Build): Promise<WriteResult> {
  const read = await db
    .from("memory_docs")
    .select("content, version")
    .eq("user_id", userId)
    .eq("doc", doc)
    .maybeSingle();
  if (read.error) return "failed";

  if (!read.data) {
    const content = build(null);
    if (typeof content === "string") return content;
    const { error } = await db.from("memory_docs").insert({ doc, content });
    return error ? writeError(error.code) : "ok";
  }

  const { version, content: current } = read.data as { version: number; content: Json };
  const content = build(current);
  if (typeof content === "string") return content;
  const { data, error } = await db
    .from("memory_docs")
    .update({ content, version: version + 1, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("doc", doc)
    .eq("version", version)
    .select("version");
  if (error) return writeError(error.code);
  return data.length === 1 ? "ok" : "conflict";
}

// Atomic write of one memory document as the signed-in user (ARCHITECTURE §3): on a version clash it
// reads again and retries once; a second clash is reported as "conflict" (the route answers 409).
export async function writeDoc(db: UserBackend, userId: string, doc: MemoryDoc, build: Build): Promise<WriteResult> {
  const first = await attempt(db, userId, doc, build);
  return first === "conflict" ? attempt(db, userId, doc, build) : first;
}
