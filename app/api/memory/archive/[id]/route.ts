import { z } from "zod";
import { answer, foreignSite, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";

// "Mi memoria" → Archivado → Borrar para siempre: deletes one archived item of the signed-in person.
// Row level security keeps it to their own rows.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: Params): Promise<Response> {
  // No body to read, but still same-origin only.
  if (foreignSite(request)) return answer(403, { error: "forbidden" });
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return answer(404, { error: "not_found" });

  const user = await requireUser("archive.delete");
  if (user instanceof Response) return user;

  try {
    const { data, error } = await user.db.from("archive_docs").delete().eq("id", id.data).select("id");
    if (error) throw new Error(error.code);
    return data.length === 1 ? answer(200, { ok: true }) : answer(404, { error: "not_found" });
  } catch (error) {
    log.error("archive.delete_failed", { error });
    return answer(503, { error: "unavailable" });
  }
}
