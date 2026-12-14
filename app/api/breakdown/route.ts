import { z } from "zod";
import { runBreakdown } from "@/lib/ai/bedrock";
import { breakDownMessage } from "@/lib/ai/break-down";
import { fitSteps, STEP_MINUTES } from "@/lib/breakdown";
import { recordEvents } from "@/lib/events";
import { activeValue } from "@/lib/learning";
import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { takeGlobalTurn, takeTurn } from "@/lib/quota";
import { freeMinutes, todayEvents } from "@/lib/schedule";
import { localNow } from "@/lib/time";
import { loadConsentedDocs } from "@/lib/turn";

// "Hazlo más pequeño" (SPEC D3): the Now Card's next action → 3 physical steps that fit in the free
// time before the next thing today. One model call, with the break_down tool forced; it spends a turn
// of the daily caps like a capture. Nothing is written to memory: the steps live on screen.
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1_024;
// The same limit as a next action's title (lib/ai/apply-turn.ts).
const breakdownInput = z.strictObject({ title: z.string().trim().min(1).max(120) });

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("breakdown");
  if (user instanceof Response) return user;

  const parsed = breakdownInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const at = new Date();
  const started = Date.now();

  let docs;
  try {
    docs = await loadConsentedDocs(user.db, ["calendar_context", "learned"]);
  } catch (error) {
    log.error("breakdown.read_failed", { error });
    return answer(503, { error: "unavailable" });
  }
  const profile = docs?.profile_rules;
  if (!docs || !profile) return answer(403, { error: "consent_required" });

  try {
    // The UTC date, as in POST /api/turn.
    const day = at.toISOString().slice(0, 10);
    if (!(await takeTurn(user.userId, day))) return answer(429, { error: "daily_cap" });
    if (!(await takeGlobalTurn(day))) {
      log.warn("breakdown.global_cap");
      return answer(429, { error: "daily_cap" });
    }
  } catch (error) {
    log.error("breakdown.quota_failed", { error });
    return answer(503, { error: "unavailable" });
  }

  const now = localNow(at, profile.tz);
  const free = freeMinutes(todayEvents(docs.calendar_context, now), now);
  // Shorter steps once the person said yes to them (learned step_minutes).
  const stepMinutes = activeValue(docs.learned, "step_minutes") ?? STEP_MINUTES;
  const model = await runBreakdown(
    breakDownMessage(parsed.data.title, { locale: profile.locale, free_minutes: free, step_minutes: stepMinutes }),
  );
  if (!model.ok) {
    log.warn("breakdown.failed", { reason: model.reason, ms: Date.now() - started });
    return answer(503, { error: "unavailable" });
  }

  const { steps, fits } = fitSteps(model.output.steps, free, stepMinutes);
  await recordEvents(user.userId, [{ type: "breakdown_requested" }]);
  log.info("breakdown.done", { fits, minutes: steps.reduce((sum, step) => sum + step.minutes, 0), ms: Date.now() - started });
  return answer(200, { steps, fits, free_minutes: free });
}
