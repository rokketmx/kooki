import { createHash, timingSafeEqual } from "node:crypto";
import { requireEnv } from "@/lib/env";
import { answer } from "@/lib/http/json-request";
import { log } from "@/lib/log";

// The scheduled routes (/api/cron/daily from .github/workflows/keepalive.yml, /api/push/daily from
// EventBridge) only answer `Authorization: Bearer <CRON_TOKEN>`;
// while CRON_TOKEN isn't set on the server they don't exist. Returns the response to send instead, or null.

const digest = (value: string) => createHash("sha256").update(value).digest();

function cronToken(): string | null {
  try {
    return requireEnv("CRON_TOKEN");
  } catch {
    return null;
  }
}

export function refuseCron(request: Request, event: string): Response | null {
  const token = cronToken();
  if (!token) return answer(404, { error: "not_found" });
  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  // Digests of the same length, so the comparison takes the same time whatever was sent.
  if (!timingSafeEqual(digest(given), digest(token))) {
    log.warn(`${event}.unauthorized`);
    return answer(401, { error: "unauthorized" });
  }
  return null;
}
