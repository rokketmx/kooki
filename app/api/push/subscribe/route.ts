import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { deleteSubscription, saveSubscription, updateLocale } from "@/lib/push/store";
import { localeInput, subscriptionInput, unsubscribeInput } from "@/lib/push/subscription";
import { loadConsentedDocs } from "@/lib/turn";

// The daily card by push, opt-in with one tap (USER-FLOWS E3, Settings). POST saves this device's
// subscription; PATCH, each time Settings opens, says whether the person still has it and in which
// language (404: they don't); DELETE removes it. Same-origin JSON only; only for an account with both consents, and
// only for an endpoint of a known push service (lib/push/subscription.ts).
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2048;

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  const user = await requireUser("push");
  if (user instanceof Response) {
    log.warn("push.subscribe_refused", { status: user.status });
    return user;
  }
  const parsed = subscriptionInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) {
    log.warn("push.subscribe_refused", { status: 400 });
    return answer(400, { error: "invalid_input" });
  }
  try {
    if (!(await loadConsentedDocs(user.db))) {
      log.warn("push.subscribe_refused", { status: 403 });
      return answer(403, { error: "consent_required" });
    }
    await saveSubscription(user.userId, parsed.data);
  } catch (error) {
    log.error("push.subscribe_failed", { error });
    return answer(503, { error: "unavailable" });
  }
  log.info("push.subscribed");
  return answer(200, { ok: true });
}

export async function PATCH(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  const user = await requireUser("push");
  if (user instanceof Response) return user;
  const parsed = localeInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  try {
    const { endpoint, locale } = parsed.data;
    return (await updateLocale(user.userId, endpoint, locale)) ? answer(200, { ok: true }) : answer(404, { error: "not_found" });
  } catch (error) {
    log.error("push.locale_failed", { error });
    return answer(503, { error: "unavailable" });
  }
}

export async function DELETE(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  const user = await requireUser("push");
  if (user instanceof Response) return user;
  const parsed = unsubscribeInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  try {
    await deleteSubscription(user.userId, parsed.data.endpoint);
  } catch (error) {
    log.error("push.unsubscribe_failed", { error });
    return answer(503, { error: "unavailable" });
  }
  return answer(200, { ok: true });
}
