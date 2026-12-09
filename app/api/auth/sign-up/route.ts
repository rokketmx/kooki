import { z } from "zod";
import { authAdmin } from "@/lib/auth/admin";
import { clientIp } from "@/lib/auth/client-ip";
import { takeSignupSlot } from "@/lib/auth/signup-limit";
import { verifyTurnstile } from "@/lib/auth/turnstile";
import { answer, crossSite, readJson } from "@/lib/http/json-request";
import { log } from "@/lib/log";

// The only way to create an account: the backend has sign-up disabled (amplify.jsonc), so a bot can't
// skip Turnstile by calling /auth/sign-up/email with the public key. The browser signs in afterwards.
export const dynamic = "force-dynamic";

const signUpInput = z.object({
  email: z.email().max(254),
  password: z.string().min(10).max(128),
  turnstileToken: z.string().min(1).max(2048),
});

export async function POST(request: Request): Promise<Response> {
  // Same-origin JSON only, and a bounded body, before anything costs a Turnstile check.
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  const parsed = signUpInput.safeParse(await readJson(request, 4_096));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const { email, password, turnstileToken } = parsed.data;

  if (!(await verifyTurnstile(turnstileToken))) return answer(403, { error: "verification_failed" });

  try {
    if (!(await takeSignupSlot(clientIp(request.headers)))) {
      return answer(429, { error: "too_many_attempts" });
    }
  } catch (error) {
    log.error("signup.limit_unavailable", { error });
    return answer(503, { error: "unavailable" });
  }

  // The name is asked in onboarding (card B1) and kept in profile_rules, not in the auth record.
  const { error } = await authAdmin().createUser({ email, password, name: "kooki" });
  if (error && error.status !== 422) {
    log.error("signup.create_user_failed", { code: error.code, status: error.status });
    return answer(503, { error: "unavailable" });
  }
  // An address that already has an account gets the same answer as a new one, so the response
  // doesn't reveal who is registered; the browser's sign-in then succeeds or fails as for anyone.
  return answer(201, { ok: true });
}
