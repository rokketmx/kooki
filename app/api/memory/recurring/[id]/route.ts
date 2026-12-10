import { z } from "zod";
import { answer, foreignSite, requireUser, writeAnswer } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { confirmWeekly } from "@/lib/memory/docs";
import { DOC_SCHEMAS } from "@/lib/memory/schema";
import { writeDoc, type WriteResult } from "@/lib/memory/write";

// USER-FLOWS I2: the person confirms a weekly event kooki proposed, with one tap. To turn it down,
// the Now Card deletes it through /api/memory/calendar_context/[id].
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Params): Promise<Response> {
  // No body to read, but still same-origin only.
  if (foreignSite(request)) return answer(403, { error: "forbidden" });
  const id = z.uuid().safeParse((await context.params).id);
  if (!id.success) return answer(404, { error: "not_found" });

  const user = await requireUser("memory.confirm_weekly");
  if (user instanceof Response) return user;

  const result = await writeDoc(user.db, user.userId, "calendar_context", (current) => {
    const next = current && confirmWeekly(current, id.data);
    if (!next) return "missing";
    const valid = DOC_SCHEMAS.calendar_context.safeParse(next);
    return valid.success ? (valid.data as Record<string, unknown>) : "invalid";
  }).catch((error: unknown): WriteResult => {
    log.error("memory.confirm_weekly.write_threw", { error });
    return "failed";
  });
  return writeAnswer(result, "memory.confirm_weekly");
}
