import { z } from "zod";
import { routing } from "@/i18n/routing";
import { runBreakdown } from "@/lib/ai/bedrock";
import { breakDownMessage } from "@/lib/ai/break-down";
import { fitSteps, STEP_MINUTES } from "@/lib/breakdown";
import { demoCookie, readSession } from "@/lib/demo/session";
import { SHORT_STEP_MINUTES } from "@/lib/learning";
import { answer, crossSite, readJson } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { takeDemoTurn } from "@/lib/quota";
import { MAX_FREE_MINUTES } from "@/lib/schedule";

// "Hazlo más pequeño" in the demo (ARCHITECTURE §6): the same model call as POST /api/breakdown, with
// the demo's caps. Alex's documents live in the browser, so it sends the free minutes it worked out from
// them. Without a session, past a cap or when the model or the backend fail, the answer is mode
// "scripted" and the browser plays its own steps: the demo never shows an error. Nothing is recorded.
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1_024;
const demoBreakdownInput = z.strictObject({
  title: z.string().trim().min(1).max(120),
  free_minutes: z.number().int().min(0).max(MAX_FREE_MINUTES),
  locale: z.enum(routing.locales),
  // Shorter steps, when Alex's learned step_minutes is in use in the browser.
  step_minutes: z.union([z.literal(SHORT_STEP_MINUTES), z.literal(STEP_MINUTES)]).optional(),
});

const scripted = (reason: string) => {
  log.info("demo.breakdown_scripted", { reason });
  return answer(200, { mode: "scripted" });
};

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  let session: string | null;
  try {
    session = readSession(demoCookie(request));
  } catch (error) {
    log.error("demo.session_unreadable", { error });
    return scripted("unavailable");
  }
  if (!session) return scripted("no_session");

  const parsed = demoBreakdownInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const { title, free_minutes: free, locale, step_minutes: stepMinutes = STEP_MINUTES } = parsed.data;
  const at = new Date();
  const started = Date.now();

  // After validation, so a refused request doesn't spend a turn.
  try {
    if (!(await takeDemoTurn(session, at.toISOString().slice(0, 10)))) return scripted("cap");
  } catch (error) {
    log.error("demo.quota_failed", { error });
    return scripted("unavailable");
  }

  const model = await runBreakdown(breakDownMessage(title, { locale, free_minutes: free, step_minutes: stepMinutes }));
  if (!model.ok) return scripted(`model_${model.reason}`);

  const { steps, fits } = fitSteps(model.output.steps, free, stepMinutes);
  log.info("demo.breakdown", { fits, ms: Date.now() - started });
  return answer(200, { mode: "ai", steps, fits, free_minutes: free });
}
