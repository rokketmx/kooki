import { signedInUser } from "@/lib/auth/server";
import { recordConsent } from "@/lib/consent/record";
import { log } from "@/lib/log";
import { onboardingInput, profileFromOnboarding } from "@/lib/memory/schema";
import { writeDoc } from "@/lib/memory/write";

// Saves cards B1, B3–B5 into the person's profile_rules, as that person (row level security applies),
// then records B2 and B6 in public.consents. Consent goes last: it is what opens capture.
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

function answer(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

const MAX_BODY_CHARS = 2_048;

// This route records legal consent, so it doesn't lean on SameSite=Lax alone: it takes only JSON (a
// cross-site form can't send that without a CORS preflight, which fails) and only same-origin fetches.
function crossSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return true;
  return !request.headers.get("content-type")?.toLowerCase().startsWith("application/json");
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY_CHARS) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  let user: Awaited<ReturnType<typeof signedInUser>>;
  try {
    user = await signedInUser();
  } catch (error) {
    log.error("onboarding.session_unavailable", { error });
    return answer(503, { error: "unavailable" });
  }
  if (!user) return answer(401, { error: "signed_out" });

  const parsed = onboardingInput.safeParse(await readJson(request));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const input = parsed.data;

  const result = await writeDoc(user.db, user.userId, "profile_rules", (current) =>
    profileFromOnboarding(input, current),
  ).catch((error: unknown) => {
    log.error("onboarding.write_threw", { error });
    return "failed" as const;
  });

  if (result === "conflict") return answer(409, { error: "conflict" });
  if (result === "failed") {
    log.error("onboarding.write_failed");
    return answer(503, { error: "unavailable" });
  }

  try {
    await recordConsent(user.userId);
  } catch (error) {
    log.error("onboarding.consent_failed", { error });
    return answer(503, { error: "unavailable" });
  }
  return answer(200, { ok: true });
}
