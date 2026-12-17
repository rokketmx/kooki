import { z } from "zod";
import { FOLLOWUP_ACTIONS, settleFollowup } from "@/lib/followups";
import { answer, crossSite, readJson, requireUser, writeAnswer } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { DOC_SCHEMAS } from "@/lib/memory/schema";
import { writeDoc, type WriteResult } from "@/lib/memory/write";
import { loadConsentedDocs } from "@/lib/turn";

// The "Ahora" card (USER-FLOWS I3b): "Ya lo hice" or "Mañana" on a follow-up, in one tap. The server
// works out the time; the request names only the item and the action.
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 64;
const settleInput = z.strictObject({ action: z.enum(FOLLOWUP_ACTIONS) });
type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Params): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return answer(404, { error: "not_found" });

  const user = await requireUser("memory.followup_settle");
  if (user instanceof Response) return user;
  const parsed = settleInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const { action } = parsed.data;

  try {
    const docs = await loadConsentedDocs(user.db, ["followups"]);
    if (!docs) return answer(403, { error: "consent_required" });
    const rules = docs.profile_rules!;
    const at = new Date();
    const result = await writeDoc(user.db, user.userId, "followups", (content) => {
      const current = content && DOC_SCHEMAS.followups.safeParse(content);
      if (!current || !current.success) return "missing";
      const next = settleFollowup(current.data, id.data, action, at, rules.tz, rules.day_start_hour);
      return next ? (next as Record<string, unknown>) : "missing";
    }).catch((error: unknown): WriteResult => {
      log.error("memory.followup_settle.write_threw", { error });
      return "failed";
    });
    if (result === "ok") log.info("memory.followup_settle", { action });
    return writeAnswer(result, "memory.followup_settle");
  } catch (error) {
    log.error("memory.followup_settle.failed", { error });
    return answer(503, { error: "unavailable" });
  }
}
