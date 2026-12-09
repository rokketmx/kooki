import { z } from "zod";
import { requireEnv } from "@/lib/env";
import { log } from "@/lib/log";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const siteverifyAnswer = z.object({ success: z.boolean() });

// Server-side check of a Cloudflare Turnstile token. Any failure (network, bad answer) counts as "not human".
export async function verifyTurnstile(token: string): Promise<boolean> {
  try {
    const answer = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({ secret: requireEnv("TURNSTILE_SECRET_KEY"), response: token }),
      signal: AbortSignal.timeout(5_000),
      cache: "no-store",
    });
    if (!answer.ok) {
      log.warn("turnstile.siteverify_status", { status: answer.status });
      return false;
    }
    return siteverifyAnswer.parse(await answer.json()).success;
  } catch (error) {
    log.error("turnstile.siteverify_failed", { error });
    return false;
  }
}
