import { z } from "zod";
import { recordEvents } from "@/lib/events";
import { answer, crossSite, readJson, requireUser, writeAnswer } from "@/lib/http/json-request";
import { answerLearned, storedLearned } from "@/lib/learning";
import { log } from "@/lib/log";
import { DOC_SCHEMAS } from "@/lib/memory/schema";
import { writeDoc, type WriteResult } from "@/lib/memory/write";

// "Lo que aprendí de ti" (USER-FLOWS E1–E2): the person's answer to one learning. "accept" applies a
// proposal; "forget" drops its value and evidence (not worked out again for 14 days); "reset" forgets it
// and learns it again only from what comes next. Same-origin JSON only. Only the kind of answer is
// recorded (learned_accepted / learned_rejected), never the value.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const MAX_BODY_BYTES = 64;
const learnedInput = z.strictObject({ action: z.enum(["accept", "forget", "reset"]) });

export async function POST(request: Request, context: Params): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return answer(404, { error: "not_found" });

  const user = await requireUser("learned");
  if (user instanceof Response) return user;
  const parsed = learnedInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const { action } = parsed.data;

  const result = await writeDoc(user.db, user.userId, "learned", (current) => {
    const next = current && answerLearned(storedLearned(current), id.data, action, new Date());
    if (!next) return "missing";
    const valid = DOC_SCHEMAS.learned.safeParse(next);
    return valid.success ? valid.data : "invalid";
  }).catch((error: unknown): WriteResult => {
    log.error("learned.write_threw", { error });
    return "failed";
  });
  if (result === "ok" && action !== "reset") {
    await recordEvents(user.userId, [{ type: action === "accept" ? "learned_accepted" : "learned_rejected" }]);
  }
  return writeAnswer(result, "learned");
}
