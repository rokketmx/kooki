import { answer } from "@/lib/http/json-request";
import { refuseCron } from "@/lib/http/cron";
import { log } from "@/lib/log";
import { sendDaily, type Vapid } from "@/lib/push/daily";

// Called by EventBridge at 8:17 in Mexico City (scripts/schedule-push.sh): one push a day, in the morning,
// to every device that opted in (USER-FLOWS E4). A repeated or late call sends nothing. Only with the cron token (lib/http/cron.ts); while the VAPID keys aren't set
// there's nothing to send. No model call. Answers counts only.
export const dynamic = "force-dynamic";

function vapid(): Vapid | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

export async function POST(request: Request): Promise<Response> {
  const refused = refuseCron(request, "push");
  if (refused) return refused;
  const keys = vapid();
  if (!keys) return answer(200, { ok: true, configured: false });
  try {
    const result = await sendDaily(keys);
    log.info("push.daily", result);
    return answer(200, { ok: true, ...result });
  } catch (error) {
    log.error("push.daily_failed", { error });
    return answer(503, { error: "unavailable" });
  }
}
