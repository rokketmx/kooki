import { answer } from "@/lib/http/json-request";
import { refuseCron } from "@/lib/http/cron";
import { log } from "@/lib/log";
import { purgeExpired } from "@/lib/purge";

// The daily job (.github/workflows/keepalive.yml), after the health check: purges what is past its
// retention (lib/purge.ts). Only with the cron token (lib/http/cron.ts). Answers counts only.
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const refused = refuseCron(request, "cron");
  if (refused) return refused;
  try {
    const purged = await purgeExpired();
    log.info("cron.purged", purged);
    return answer(200, { ok: true, purged });
  } catch (error) {
    log.error("cron.purge_failed", { error });
    return answer(503, { error: "unavailable" });
  }
}
