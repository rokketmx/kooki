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
import { agendaFor, cleanReply, deadlinesFor, parkedUpdates, triedToFile } from "@/lib/turn-result";
import { followupHoursFor } from "@/lib/learning";

// One capture → one model call → memory updates → one reply (CLAUDE §6). Same-origin JSON only.
// A capture is text, a photo (a cleaned JPEG ≤ 1 MB, as base64) or both. If the model is unavailable
// or keeps answering out of shape, the text is parked in parking_lot and the browser shows its own
// calm message (mode "parked"); a photo the model couldn't read isn't kept anywhere.
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 4 * MAX_INPUT + MAX_PHOTO_BASE64 + 256;
// How far back a capture that waited on the phone is filed under its own moment: the days the meals keep.
const MAX_WAIT_MS = 6 * 24 * 3600 * 1000;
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
    // It was dictated (the browser wrote it down; the audio never comes here).
    voice: z.literal(true).optional(),
    // It waited on the phone for a connection (USER-FLOWS §12): "today" and "just now" mean then.
    captured_at: z.iso.datetime().optional(),
    // Whose screen it was written on. It only has to match the session, which is what decides the account:
    // a tab left open after someone else logged in mustn't file into their memory.
    account: z.string().min(1).max(64).optional(),
  })
  .refine((input) => input.text.length > 0 || input.photo !== undefined);

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("turn");
  if (user instanceof Response) return user;

  const parsed = turnInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  if (parsed.data.account && parsed.data.account !== user.userId) return answer(409, { error: "other_account" });
  const input = parsed.data.text;
  const raw = parsed.data.photo === undefined ? undefined : decodePhoto(parsed.data.photo);
  const photo = raw === undefined ? undefined : raw && cleanJpeg(raw);
  if (photo === null) return answer(400, { error: "invalid_photo" });
  const started = Date.now();
  const waited = waitedSince(parsed.data.captured_at, started);
  const at = waited ?? new Date(started);

  let docs;
  try {
    docs = await loadConsentedDocs(user.db);
  } catch (error) {
    log.error("turn.read_failed", { error });
    return answer(503, { error: "unavailable" });
  }
  const profile = docs?.profile_rules;
  if (!docs || !profile) return answer(403, { error: "consent_required" });

  // Nobody is looking at the answer of a capture that waited, so it asks nothing.
  const context = { ...turnContext(docs, at), ...(waited && { hints: [] }) };
  try {
    // The UTC date, not the profile's: changing time zone in settings mustn't open a new day's quota.
    const day = new Date(started).toISOString().slice(0, 10);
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
    source: photo ? "photo" : parsed.data.shared ? "shared" : parsed.data.voice ? "voice" : "text",
    profile,
    familyIds: new Set((docs.family?.members ?? []).map((member) => member.id)),
    followupHours: followupHoursFor(docs.learned),
  };

  // Only the text can wait in parked ideas; the photo stays in the person's capture box.
  const park = async (reason: string): Promise<Response> => {
    const { saved } = input
      ? await saveUpdates(user.db, user.userId, parkedUpdates(input), applyContext, docs)
      : { saved: [] };
    await recordEvents(user.userId, capturedEvents(parsed.data));
    log.warn("turn.parked", { reason, parked: saved.length > 0, photo: !!photo, ms: Date.now() - started });
    return answer(200, { mode: "parked", parked: saved.length > 0, photo_unread: !!photo });
  };

  const model = await runTurn(turnMessage(docs, context, input), photo);
  if (!model.ok) return park(model.reason);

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
  // The reply says it's noted, but none of it could be filed: the person's words are kept instead.
  if (state_updates.length > 0 && result.saved.length === 0 && result.unsaved === 0) {
    log.warn("turn.nothing_filed", { tried: triedToFile(state_updates) });
    return park("nothing_filed");
  }
  const reply = cleanReply(assistant_reply, context.hints, photo ? null : input);
  const mealAdded = state_updates.some((u) => u.op === "add" && u.doc === "nutrition_log") && "nutrition_log" in result.written;
  await recordEvents(user.userId, [
    ...capturedEvents(parsed.data),
    ...(reply.hint ? [{ type: "hint_shown", hint: reply.hint.type } as const] : []),
    // An event's time is when it's recorded: a meal that waited on the phone would teach the wrong hour.
    ...(mealAdded && !waited ? [{ type: "meal_logged" } as const] : []),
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

// When the capture was written, if that was a while ago; undefined for one sent as it was written (or with
// a time the phone's clock got wrong).
function waitedSince(capturedAt: string | undefined, now: number): Date | undefined {
  if (!capturedAt) return undefined;
  const at = Date.parse(capturedAt);
  return at <= now && now - at <= MAX_WAIT_MS ? new Date(at) : undefined;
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
