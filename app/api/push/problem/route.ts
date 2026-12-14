import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { problemInput } from "@/lib/push/subscription";

// A device that couldn't turn the daily card on says at which step and with what kind of error: that only
// happens in the browser, so nothing else would tell. Code words from a fixed list, logged without who
// it was; nothing is stored.
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256;

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  const user = await requireUser("push");
  if (user instanceof Response) return user;
  const parsed = problemInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  log.warn("push.device_problem", parsed.data);
  return answer(200, { ok: true });
}
