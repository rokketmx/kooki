import { z } from "zod";
import { answer, foreignSite, requireUser, writeAnswer } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { EMPTY } from "@/lib/memory/apply";
import { ARCHIVE_DOCS, restoreItem } from "@/lib/memory/archive";
import { DOC_SCHEMAS } from "@/lib/memory/schema";
import { writeDoc, type WriteResult } from "@/lib/memory/write";

// "Mi memoria" → Archivado → Recuperar: puts an archived item back in the list it came from, then
// removes it from the archive. Restoring twice is safe: an item that's back already isn't duplicated.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
type Json = Record<string, unknown>;

// The row is the person's own, but it's checked like any other input before it reaches a document.
const archivedRow = z.object({
  doc: z.enum(ARCHIVE_DOCS),
  place: z.string().max(16),
  item: z.looseObject({ id: z.uuid() }),
});

export async function POST(request: Request, context: Params): Promise<Response> {
  // No body to read, but still same-origin only.
  if (foreignSite(request)) return answer(403, { error: "forbidden" });
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return answer(404, { error: "not_found" });

  const user = await requireUser("archive.restore");
  if (user instanceof Response) return user;

  let row;
  try {
    const { data, error } = await user.db.from("archive_docs").select("doc, place, item").eq("id", id.data).maybeSingle();
    if (error) throw new Error(error.code);
    if (!data) return answer(404, { error: "not_found" });
    row = archivedRow.safeParse(data);
  } catch (error) {
    log.error("archive.read_failed", { error });
    return answer(503, { error: "unavailable" });
  }
  if (!row.success) return answer(400, { error: "invalid_input" });
  const { doc, place, item } = row.data;

  let present = false;
  const result = await writeDoc(user.db, user.userId, doc, (current) => {
    const next = restoreItem(doc, current ?? (EMPTY[doc] as Json), place, item);
    present = next === "present";
    if (next === "present") return "missing";
    if (next === null) return "invalid";
    const valid = DOC_SCHEMAS[doc].safeParse(next);
    return valid.success ? (valid.data as Json) : "invalid";
  }).catch((error: unknown): WriteResult => {
    log.error("archive.restore.write_threw", { error });
    return "failed";
  });
  if (result !== "ok" && !(result === "missing" && present)) return writeAnswer(result, "archive.restore");

  // The item is back. If taking it off the archive fails, a second "Recuperar" finishes the job.
  const removed = await user.db.from("archive_docs").delete().eq("id", id.data);
  if (removed.error) log.warn("archive.restore.cleanup_failed", { error: removed.error.code });
  return answer(200, { ok: true });
}
