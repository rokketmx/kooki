import { z } from "zod";
import { runTurn } from "@/lib/ai/bedrock";
import { turnMessage } from "@/lib/ai/system-prompt";
import { MAX_INPUT } from "@/lib/capture";
import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import type { ApplyContext } from "@/lib/memory/apply";
import { hasConsented } from "@/lib/memory/profile";
import { cleanJpeg, decodePhoto, MAX_PHOTO_BASE64 } from "@/lib/photos/jpeg";
import { discardPhoto, storePhoto } from "@/lib/photos/store";
import { turnContext } from "@/lib/proactive";
import { takePhoto, takeTurn } from "@/lib/quota";
import { cleanReply, loadDocs, parkedUpdate, saveUpdates } from "@/lib/turn";

// One capture → one model call → memory updates → one reply (CLAUDE §6). Same-origin JSON only.
// A capture is text, a photo (a cleaned JPEG ≤ 1 MB, as base64) or both. If the model is unavailable
// or keeps answering out of shape, the text is parked in parking_lot and the browser shows its own
// calm message (mode "parked"); a photo the model couldn't read isn't kept anywhere.
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 4 * MAX_INPUT + MAX_PHOTO_BASE64 + 256;
const turnInput = z
  .strictObject({
    text: z.string().trim().max(MAX_INPUT).default(""),
    photo: z.string().max(MAX_PHOTO_BASE64).optional(),
  })
  .refine((input) => input.text.length > 0 || input.photo !== undefined);

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("turn");
  if (user instanceof Response) return user;

  const parsed = turnInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const input = parsed.data.text;
  const raw = parsed.data.photo === undefined ? undefined : decodePhoto(parsed.data.photo);
  const photo = raw === undefined ? undefined : raw && cleanJpeg(raw);
  if (photo === null) return answer(400, { error: "invalid_photo" });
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
    const day = at.toISOString().slice(0, 10);
    if (photo && !(await takePhoto(user.userId, day))) return answer(429, { error: "photo_cap" });
    if (!(await takeTurn(user.userId, day))) return answer(429, { error: "daily_cap" });
  } catch (error) {
    log.error("turn.quota_failed", { error });
    return answer(503, { error: "unavailable" });
  }

  const applyContext: ApplyContext = {
    at,
    now: context.now,
    source: photo ? "photo" : "text",
    profile,
    familyIds: new Set((docs.family?.members ?? []).map((member) => member.id)),
  };

  const model = await runTurn(turnMessage(docs, context, input), photo);
  if (!model.ok) {
    // Only the text can wait in parked ideas; the photo stays in the person's capture box.
    const { saved } = input
      ? await saveUpdates(user.db, user.userId, [parkedUpdate(input)], applyContext, docs)
      : { saved: [] };
    log.warn("turn.parked", { reason: model.reason, parked: saved.length === 1, photo: !!photo, ms: Date.now() - started });
    return answer(200, { mode: "parked", parked: saved.length === 1, photo_unread: !!photo });
  }

  const { intent, state_updates, assistant_reply } = model.output;
  // A photo is kept only when it becomes a meal; anything else read from it is filed as text.
  if (photo && state_updates.some((u) => u.doc === "nutrition_log" && u.op === "add")) {
    applyContext.photoKey = await storePhoto(user.userId, photo).catch((error: unknown) => {
      log.error("turn.photo_store_failed", { error });
      return undefined;
    });
  }
  const result = await saveUpdates(user.db, user.userId, state_updates, applyContext, docs);
  // The meal didn't make it (dropped or a version clash): the photo goes too.
  if (applyContext.photoKey && !result.saved.includes("nutrition_log")) {
    await discardPhoto(applyContext.photoKey).catch((error: unknown) => log.warn("turn.photo_discard_failed", { error }));
    applyContext.photoKey = undefined;
  }
  const reply = cleanReply(assistant_reply, context.hints);
  log.info("turn.done", {
    intent,
    updates: state_updates.length,
    saved: result.saved.length,
    unsaved: result.unsaved,
    dropped: result.dropped,
    archived: result.archived,
    hint: reply.hint?.type ?? null,
    photo: photo ? (applyContext.photoKey ? "stored" : "read") : null,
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
