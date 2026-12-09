import { z } from "zod";
import { runTurn } from "@/lib/ai/bedrock";
import { turnMessage } from "@/lib/ai/system-prompt";
import { MAX_INPUT } from "@/lib/capture";
import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { hasConsented } from "@/lib/memory/profile";
import { turnContext } from "@/lib/proactive";
import { takeTurn } from "@/lib/quota";
import { cleanReply, loadDocs, parkedUpdate, saveUpdates } from "@/lib/turn";

// One capture → one model call → memory updates → one reply (CLAUDE §6). Same-origin JSON only.
// If the model is unavailable or keeps answering out of shape, the capture is parked in
// parking_lot and the browser shows its own calm message (mode "parked").
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 4 * MAX_INPUT + 256;
const turnInput = z.strictObject({ text: z.string().trim().min(1).max(MAX_INPUT) });

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("turn");
  if (user instanceof Response) return user;

  const parsed = turnInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const input = parsed.data.text;
  const at = new Date();
  const started = Date.now();

  let docs;
  try {
    const consent = await user.db
      .from("consents")
      .select("adult_confirmed_at, sensitive_consent_at, privacy_version")
      .maybeSingle();
    if (consent.error) throw new Error(consent.error.code ?? "consent_read_failed");
    if (!hasConsented(consent.data)) return answer(403, { error: "consent_required" });
    docs = await loadDocs(user.db);
  } catch (error) {
    log.error("turn.read_failed", { error });
    return answer(503, { error: "unavailable" });
  }
  const profile = docs.profile_rules;
  if (!profile) return answer(403, { error: "consent_required" });

  const context = turnContext(docs, at);
  try {
    // The UTC date, not the profile's: changing time zone in settings mustn't open a new day's quota.
    if (!(await takeTurn(user.userId, at.toISOString().slice(0, 10)))) return answer(429, { error: "daily_cap" });
  } catch (error) {
    log.error("turn.quota_failed", { error });
    return answer(503, { error: "unavailable" });
  }

  const applyContext = {
    at,
    now: context.now,
    source: "text" as const,
    profile,
    familyIds: new Set((docs.family?.members ?? []).map((member) => member.id)),
  };

  const model = await runTurn(turnMessage(docs, context, input));
  if (!model.ok) {
    const { saved } = await saveUpdates(user.db, user.userId, [parkedUpdate(input)], applyContext, docs);
    log.warn("turn.parked", { reason: model.reason, parked: saved.length === 1, ms: Date.now() - started });
    return answer(200, { mode: "parked", parked: saved.length === 1 });
  }

  const { intent, state_updates, assistant_reply } = model.output;
  const result = await saveUpdates(user.db, user.userId, state_updates, applyContext, docs);
  const reply = cleanReply(assistant_reply, context.hints);
  log.info("turn.done", {
    intent,
    updates: state_updates.length,
    saved: result.saved.length,
    unsaved: result.unsaved,
    dropped: result.dropped,
    archived: result.archived,
    hint: reply.hint?.type ?? null,
    ms: Date.now() - started,
  });
  return answer(200, {
    mode: "ai",
    intent,
    reply,
    saved: result.saved,
    unsaved: result.unsaved,
    archived: result.archived,
    free_minutes: context.free_minutes_until_next_event,
  });
}
