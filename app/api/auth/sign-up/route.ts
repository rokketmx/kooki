import { z } from "zod";
import { authAdmin } from "@/lib/auth/admin";
import { clientIp } from "@/lib/auth/client-ip";
import { takeSignupSlot } from "@/lib/auth/signup-limit";
import { verifyTurnstile } from "@/lib/auth/turnstile";
import { log } from "@/lib/log";

// The only way to create an account: the backend has sign-up disabled (amplify.jsonc), so a bot can't
// skip Turnstile by calling /auth/sign-up/email with the public key. The browser signs in afterwards.
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

const signUpInput = z.object({
  email: z.email().max(254),
  password: z.string().min(10).max(128),
  turnstileToken: z.string().min(1).max(2048),
});

const PRIVATE_V4: ReadonlyArray<readonly [number, number, number]> = [
  // [first octet, second octet low, second octet high]
  [10, 0, 255],
  [127, 0, 255],
  [172, 16, 31],
  [192, 168, 168],
  [100, 64, 127],
];

function addressKind(address: string): "public" | "private" | "invalid" {
  const v4 = address.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return PRIVATE_V4.some(([first, low, high]) => a === first && b >= low && b <= high) ? "private" : "public";
  }
  if (!address.includes(":")) return "invalid";
  const v6 = address.toLowerCase();
  return v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) ? "private" : "public";
}

function answer(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

export async function POST(request: Request): Promise<Response> {
  const parsed = signUpInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const { email, password, turnstileToken } = parsed.data;

  if (!(await verifyTurnstile(turnstileToken))) return answer(403, { error: "verification_failed" });

  // Temporary, to confirm on preview that clientIp's entry is the caller's public address. Only whether
  // each position is public or private is logged, never an address. Removed before PR #5 merges.
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").map((entry) => entry.trim()) ?? [];
  log.info("signup.forwarded_shape", { count: forwarded.length, kinds: forwarded.map(addressKind) });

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
