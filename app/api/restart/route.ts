import { z } from "zod";
import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { DOC_SCHEMAS } from "@/lib/memory/schema";
import { isAway, staleFollowups } from "@/lib/restart";
import { archiveItems, loadConsentedDocs } from "@/lib/turn";

// Reinicio sin culpa (USER-FLOWS D6): the browser calls it when it opens after days away. The server
// checks the absence itself and files in Archived, without asking, the follow-ups whose check came
// round more than 3 days ago. Idempotent: once they're filed (or the person is back), it does nothing.
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 64;
const restartInput = z.strictObject({});

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("restart");
  if (user instanceof Response) return user;
  if (!restartInput.safeParse(await readJson(request, MAX_BODY_BYTES)).success) return answer(400, { error: "invalid_input" });
  const at = new Date();

  try {
    const docs = await loadConsentedDocs(user.db);
    if (!docs) return answer(403, { error: "consent_required" });
    // learned is rewritten when kooki opens (lib/learned-store.ts): it says nothing about being away.
    const { data, error } = await user.db.from("memory_docs").select("updated_at").neq("doc", "learned");
    if (error) throw new Error(error.code ?? "read_failed");
    if (!isAway(((data ?? []) as { updated_at: string }[]).map((row) => row.updated_at), at)) {
      return answer(200, { away: false, archived: 0 });
    }
    const stale = staleFollowups(docs.followups, at);
    // Checked again on the document as the write reads it.
    const pick = (content: Record<string, unknown>) => {
      const parsed = DOC_SCHEMAS.followups.safeParse(content);
      return parsed.success ? staleFollowups(parsed.data, at) : [];
    };
    const archived = stale.length > 0 && docs.followups ? await archiveItems(user.db, user.userId, "followups", docs.followups, pick) : 0;
    log.info("restart.done", { stale: stale.length, archived });
    return answer(200, { away: true, archived });
  } catch (error) {
    log.error("restart.failed", { error });
    return answer(503, { error: "unavailable" });
  }
}
