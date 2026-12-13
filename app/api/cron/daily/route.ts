import { createHash, timingSafeEqual } from "node:crypto";
import { requireEnv } from "@/lib/env";
import { answer } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { purgeExpired } from "@/lib/purge";

// The daily job (.github/workflows/keepalive.yml), after the health check: purges what is past its
// retention (lib/purge.ts). Only with `Authorization: Bearer <CRON_TOKEN>`; while CRON_TOKEN isn't set
// on the server the route doesn't exist. Answers counts only.
export const dynamic = "force-dynamic";

const digest = (value: string) => createHash("sha256").update(value).digest();

function cronToken(): string | null {
  try {
    return requireEnv("CRON_TOKEN");
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<Response> {
  const token = cronToken();
  if (!token) return answer(404, { error: "not_found" });
  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  // Digests of the same length, so the comparison takes the same time whatever was sent.
  if (!timingSafeEqual(digest(given), digest(token))) {
    log.warn("cron.unauthorized");
    return answer(401, { error: "unauthorized" });
  }
  try {
    const purged = await purgeExpired();
    log.info("cron.purged", purged);
    return answer(200, { ok: true, purged });
  } catch (error) {
    log.error("cron.purge_failed", { error });
    return answer(503, { error: "unavailable" });
  }
}
