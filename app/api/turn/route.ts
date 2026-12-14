import { z } from "zod";
import { runTurn } from "@/lib/ai/bedrock";
import { turnMessage } from "@/lib/ai/system-prompt";
import { MAX_INPUT } from "@/lib/capture";
import { type NewEvent, recordEvents } from "@/lib/events";
import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import type { ApplyContext } from "@/lib/memory/apply";
import { cleanJpeg, decodePhoto, MAX_PHOTO_BASE64 } from "@/lib/photos/jpeg";
import { discardPhoto, storePhoto } from "@/lib/photos/store";
import { HINT_TYPES, type HintType } from "@/lib/hint-types";
import { turnContext } from "@/lib/proactive";
import { takeGlobalTurn, takePhoto, takeTurn } from "@/lib/quota";
import { keepsPhoto, loadConsentedDocs, saveUpdates } from "@/lib/turn";
import { agendaFor, cleanReply, deadlinesFor, parkedUpdate } from "@/lib/turn-result";
import { followupHoursFor } from "@/lib/learning";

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
    // The kind of hint on screen when this was captured: the person took it up (hint_accepted).
    hint: z.enum(HINT_TYPES).optional(),
    // Of the last "Make it smaller" steps, only the first was marked done (breakdown_first_step_only).
    first_step_only: z.literal(true).optional(),
    // The text came from another app through the share sheet (USER-FLOWS I5: a school group's message).
    shared: z.literal(true).optional(),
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
    docs = await loadConsentedDocs(user.db);
  } catch (error) {
    log.error("turn.read_failed", { error });
    return answer(503, { error: "unavailable" });
  }
  const profile = docs?.profile_rules;
  if (!docs || !profile) return answer(403, { error: "consent_required" });

  const context = turnContext(docs, at);
  try {
    // The UTC date, not the profile's: changing time zone in settings mustn't open a new day's quota.
    const day = at.toISOString().slice(0, 10);
    if (photo && !(await takePhoto(user.userId, day))) return answer(429, { error: "photo_cap" });
    if (!(await takeTurn(user.userId, day))) return answer(429, { error: "daily_cap" });
    // After the account's own cap, so an account past it can't spend everybody's turns. Same answer:
    // the browser parks the capture calmly either way.
    if (!(await takeGlobalTurn(day))) {
      log.warn("turn.global_cap");
      return answer(429, { error: "daily_cap" });
    }
  } catch (error) {
    log.error("turn.quota_failed", { error });
    return answer(503, { error: "unavailable" });
  }

  const applyContext: ApplyContext = {
    at,
    now: context.now,
    source: photo ? "photo" : parsed.data.shared ? "shared" : "text",
    profile,
    familyIds: new Set((docs.family?.members ?? []).map((member) => member.id)),
    followupHours: followupHoursFor(docs.learned),
  };

  const model = await runTurn(turnMessage(docs, context, input), photo);
  if (!model.ok) {
    // Only the text can wait in parked ideas; the photo stays in the person's capture box.
    const { saved } = input
      ? await saveUpdates(user.db, user.userId, [parkedUpdate(input)], applyContext, docs)
      : { saved: [] };
    await recordEvents(user.userId, capturedEvents(parsed.data));
    log.warn("turn.parked", { reason: model.reason, parked: saved.length === 1, photo: !!photo, ms: Date.now() - started });
    return answer(200, { mode: "parked", parked: saved.length === 1, photo_unread: !!photo });
  }

  const { intent, state_updates, assistant_reply } = model.output;
  // A photo is kept only when it becomes a meal or a one-off event (a school flyer); anything else read
  // from it is filed as text.
  const keepable = (u: (typeof state_updates)[number]) =>
    u.op === "add" && (u.doc === "nutrition_log" || (u.doc === "calendar_context" && u.data?.repeat_days === undefined));
  if (photo && state_updates.some(keepable)) {
    applyContext.photoKey = await storePhoto(user.userId, photo).catch((error: unknown) => {
      log.error("turn.photo_store_failed", { error });
      return undefined;
    });
  }
  let result: Awaited<ReturnType<typeof saveUpdates>> | undefined;
  try {
    result = await saveUpdates(user.db, user.userId, state_updates, applyContext, docs);
  } finally {
    // Neither the meal nor the event made it (dropped, a version clash or an error): the photo goes too.
    if (applyContext.photoKey && !(result && keepsPhoto(result.written, applyContext.photoKey))) {
      const key = applyContext.photoKey;
      await discardPhoto(key)
        .catch(() => discardPhoto(key))
        .catch((error: unknown) => log.warn("turn.photo_discard_failed", { error }));
      applyContext.photoKey = undefined;
    }
  }
  const reply = cleanReply(assistant_reply, context.hints);
  const mealAdded = state_updates.some((u) => u.op === "add" && u.doc === "nutrition_log") && "nutrition_log" in result.written;
  await recordEvents(user.userId, [
    ...capturedEvents(parsed.data),
    ...(reply.hint ? [{ type: "hint_shown", hint: reply.hint.type } as const] : []),
    ...(mealAdded ? [{ type: "meal_logged" } as const] : []),
  ]);
  const deadlines = deadlinesFor(docs.calendar_context, result.written, context.now.date);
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
    deadlines,
    agenda: agendaFor(docs, result.written, context.now),
    free_minutes: context.free_minutes_until_next_event,
  });
}

// Every turn that got past the caps is a capture; one sent while a hint was on screen took it up, and
// it says whether the last steps stopped at the first one.
function capturedEvents({ hint, first_step_only }: { hint?: HintType; first_step_only?: true }): NewEvent[] {
  return [
    { type: "capture" },
    ...(hint ? [{ type: "hint_accepted", hint } as const] : []),
    ...(first_step_only ? [{ type: "breakdown_first_step_only" } as const] : []),
  ];
}
