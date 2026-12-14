import { recordConsent, renewConsent } from "@/lib/consent/record";
import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { consentRenewal, onboardingInput, profileFromOnboarding } from "@/lib/memory/schema";
import { writeDoc } from "@/lib/memory/write";

// Saves cards B1, B3–B5 into the person's profile_rules, as that person (row level security applies),
// then records B2 and B6 in public.consents. Consent goes last: it is what opens capture.
// It records legal consent, so it takes only same-origin JSON (lib/http/json-request.ts).
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2_048;

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("onboarding");
  if (user instanceof Response) return user;

  const parsed = onboardingInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const input = parsed.data;

  const result = await writeDoc(user.db, user.userId, "profile_rules", (current) =>
    profileFromOnboarding(input, current),
  ).catch((error: unknown) => {
    log.error("onboarding.write_threw", { error });
    return "failed" as const;
  });

  if (result === "conflict") return answer(409, { error: "conflict" });
  if (result !== "ok") {
    log.error("onboarding.write_failed", { result });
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

// The privacy notice changed for someone who already onboarded: records B6 for the current one and
// leaves profile_rules alone. 409 when there is no earlier onboarding to renew.
export async function PATCH(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("onboarding");
  if (user instanceof Response) return user;

  if (!consentRenewal.safeParse(await readJson(request, MAX_BODY_BYTES)).success) return answer(400, { error: "invalid_input" });

  try {
    return (await renewConsent(user.userId)) ? answer(200, { ok: true }) : answer(409, { error: "onboarding_required" });
  } catch (error) {
    log.error("onboarding.renew_failed", { error });
    return answer(503, { error: "unavailable" });
  }
}
