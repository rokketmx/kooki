import { answer, crossSite, readJson, requireUser, writeAnswer } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { DOC_SCHEMAS, profilePatch } from "@/lib/memory/schema";
import { writeDoc } from "@/lib/memory/write";

// Settings: change the onboarding answers (name, focus, start hour, what overwhelms) in
// profile_rules, as the signed-in person; the main screen's switch turns fog mode (low_energy) on and
// off, and the one in Settings turns calorie estimates on and off (nutrition_mode). The profile exists once onboarding is done.
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1_024;

export async function PATCH(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("profile");
  if (user instanceof Response) return user;

  const parsed = profilePatch.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });

  const result = await writeDoc(user.db, user.userId, "profile_rules", (current) => {
    if (!current) return "missing";
    const next = DOC_SCHEMAS.profile_rules.safeParse({ ...current, ...parsed.data });
    return next.success ? next.data : "invalid";
  }).catch((error: unknown) => {
    log.error("profile.write_threw", { error });
    return "failed" as const;
  });
  return writeAnswer(result, "profile");
}
