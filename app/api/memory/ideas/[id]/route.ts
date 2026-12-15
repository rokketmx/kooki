import { z } from "zod";
import { answer, crossSite, readJson, requireUser, writeAnswer } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { IDEA_ACTIONS, postpone } from "@/lib/memory/ideas";
import { DOC_SCHEMAS } from "@/lib/memory/schema";
import { writeDoc, type WriteResult } from "@/lib/memory/write";
import { localNow } from "@/lib/time";
import { archiveItems, loadConsentedDocs } from "@/lib/turn";

// "Revisar ideas" (USER-FLOWS D): one parked idea at a time. "start" and "later" keep it and bring
// it back on Saturday (the server works out the day); "archive" files it in Archived, where it can be
// restored.
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 64;
const reviewInput = z.strictObject({ action: z.enum(IDEA_ACTIONS) });
type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Params): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return answer(404, { error: "not_found" });

  const user = await requireUser("memory.idea_review");
  if (user instanceof Response) return user;
  const parsed = reviewInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const { action } = parsed.data;

  try {
    const docs = await loadConsentedDocs(user.db, ["parking_lot"]);
    if (!docs) return answer(403, { error: "consent_required" });
    if (!docs.parking_lot?.ideas.some((idea) => idea.id === id.data)) return answer(404, { error: "not_found" });

    if (action === "archive") {
      // Checked again on the document as the write reads it.
      const pick = (content: Record<string, unknown>) => {
        const current = DOC_SCHEMAS.parking_lot.safeParse(content);
        return current.success && current.data.ideas.some((idea) => idea.id === id.data) ? [id.data] : [];
      };
      const archived = await archiveItems(user.db, user.userId, "parking_lot", docs.parking_lot, pick);
      log.info("memory.idea_review", { action, archived });
      if (archived === 1) return answer(200, { ok: true });
      // Another tab archived or deleted it meanwhile: it's gone, not a failure.
      const again = await loadConsentedDocs(user.db, ["parking_lot"]);
      const still = again?.parking_lot?.ideas.some((idea) => idea.id === id.data);
      return still === false ? answer(404, { error: "not_found" }) : answer(503, { error: "unavailable" });
    }

    const today = localNow(new Date(), docs.profile_rules!.tz).date;
    const result = await writeDoc(user.db, user.userId, "parking_lot", (content) => {
      const current = content && DOC_SCHEMAS.parking_lot.safeParse(content);
      if (!current || !current.success) return "missing";
      const next = postpone(current.data, id.data, today);
      return next ? (next as Record<string, unknown>) : "missing";
    }).catch((error: unknown): WriteResult => {
      log.error("memory.idea_review.write_threw", { error });
      return "failed";
    });
    if (result === "ok") log.info("memory.idea_review", { action });
    return writeAnswer(result, "memory.idea_review");
  } catch (error) {
    log.error("memory.idea_review.failed", { error });
    return answer(503, { error: "unavailable" });
  }
}
