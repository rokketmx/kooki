import { z } from "zod";
import { authAdmin } from "@/lib/auth/admin";
import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { deleteUserPhotos } from "@/lib/photos/store";

// Settings → Borrar cuenta (USER-FLOWS F). The screen asks the person to type a word first; the body
// repeats that intent so a stray call can't delete anything. Deleting the auth user takes their
// sessions with it, and every table of ours references it with on delete cascade (memory_docs,
// consents, archive_docs, photos…), so nothing of theirs is left behind. Their photos in S3 go first:
// if that fails, the account stays, so no photo is left that nobody could reach.
export const dynamic = "force-dynamic";

const confirmation = z.strictObject({ confirm: z.literal("delete-my-account") });

export async function DELETE(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("account");
  if (user instanceof Response) return user;

  if (!confirmation.safeParse(await readJson(request, 256)).success) return answer(400, { error: "invalid_input" });

  try {
    await deleteUserPhotos(user.userId);
    const { error } = await authAdmin().deleteUser({ userId: user.userId });
    if (error) throw new Error(error.code ?? "delete_failed");
  } catch (error) {
    log.error("account.delete_failed", { error });
    return answer(503, { error: "unavailable" });
  }
  log.info("account.deleted");
  return answer(200, { ok: true });
}
