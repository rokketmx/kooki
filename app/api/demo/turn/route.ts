import { z } from "zod";
import { runTurn } from "@/lib/ai/bedrock";
import { turnMessage } from "@/lib/ai/system-prompt";
import { MAX_INPUT } from "@/lib/capture";
import { demoCookie, readSession } from "@/lib/demo/session";
import { answer, crossSite, readJson } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import type { ApplyContext } from "@/lib/memory/apply";
import { MEMORY_DOCS, type MemoryDoc } from "@/lib/memory/docs";
import { DOC_SCHEMAS, type LoadedDocs } from "@/lib/memory/schema";
import { cleanJpeg, decodePhoto, MAX_PHOTO_BASE64 } from "@/lib/photos/jpeg";
import { turnContext } from "@/lib/proactive";
import { takeDemoTurn } from "@/lib/quota";
import { applyUpdates, cleanReply, deadlinesFor, triedToFile } from "@/lib/turn-result";
import { followupHoursFor } from "@/lib/learning";

// A demo turn (ARCHITECTURE §6): the same model call and checks as POST /api/turn, on the documents of
// Alex that the browser keeps. Nothing is written anywhere and no photo is kept: the answer carries the
// documents as they end up, and the browser stores them. Past a cap, without a session, or when the
// model or the backend fail, the answer is mode "scripted" and the browser plays its scripted reply:
// the demo never shows an error.
export const dynamic = "force-dynamic";

// Each document is checked against its schema, like a row read from memory_docs; the size cap keeps
// the model's input near the 15 KB an account's memory gets (CLAUDE §6).
const MAX_DOCS_BYTES = 24_000;
const MAX_BODY_BYTES = 4 * MAX_INPUT + MAX_PHOTO_BASE64 + MAX_DOCS_BYTES;
const docsInput = z.strictObject(
  Object.fromEntries(MEMORY_DOCS.map((doc) => [doc, DOC_SCHEMAS[doc].optional()])) as {
    [K in MemoryDoc]: z.ZodOptional<(typeof DOC_SCHEMAS)[K]>;
  },
);
const demoInput = z
  .strictObject({
    text: z.string().trim().max(MAX_INPUT).default(""),
    photo: z.string().max(MAX_PHOTO_BASE64).optional(),
    docs: docsInput,
  })
  .refine((input) => input.text.length > 0 || input.photo !== undefined)
  .refine((input) => input.docs.profile_rules !== undefined)
  .refine((input) => new TextEncoder().encode(JSON.stringify(input.docs)).length <= MAX_DOCS_BYTES);

const scripted = (reason: string) => {
  log.info("demo.scripted", { reason });
  return answer(200, { mode: "scripted" });
};

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  // The cookie first (an HMAC, no database): without a session nothing else is worth reading.
  let session: string | null;
  try {
    session = readSession(demoCookie(request));
  } catch (error) {
    log.error("demo.session_unreadable", { error });
    return scripted("unavailable");
  }
  if (!session) return scripted("no_session");

  const parsed = demoInput.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const { text: input, docs: sent } = parsed.data;
  const raw = parsed.data.photo === undefined ? undefined : decodePhoto(parsed.data.photo);
  const photo = raw === undefined ? undefined : raw && cleanJpeg(raw);
  if (photo === null) return answer(400, { error: "invalid_photo" });
  const docs = sent as LoadedDocs;
  const profile = docs.profile_rules;
  if (!profile) return answer(400, { error: "invalid_input" });
  const at = new Date();
  const started = Date.now();

  // After validation, so a refused request doesn't spend a turn.
  try {
    if (!(await takeDemoTurn(session, at.toISOString().slice(0, 10)))) return scripted("cap");
  } catch (error) {
    // Backend paused or a missing secret: fail closed, with the scripted reply.
    log.error("demo.quota_failed", { error });
    return scripted("unavailable");
  }

  const context = turnContext(docs, at);
  const applyContext: ApplyContext = {
    at,
    now: context.now,
    source: photo ? "photo" : "text",
    profile,
    familyIds: new Set((docs.family?.members ?? []).map((member) => member.id)),
    followupHours: followupHoursFor(docs.learned),
  };
  const model = await runTurn(turnMessage(docs, context, input), photo);
  if (!model.ok) return scripted(`model_${model.reason}`);

  const { intent, state_updates, assistant_reply } = model.output;
  const result = applyUpdates(state_updates, applyContext, docs);
  // Same as an account: a reply that says "noted" over nothing isn't shown.
  if (state_updates.length > 0 && Object.keys(result.written).length === 0) {
    log.warn("demo.nothing_filed", { tried: triedToFile(state_updates) });
    return scripted("nothing_filed");
  }
  const reply = cleanReply(assistant_reply, context.hints, photo ? null : input);
  log.info("demo.turn", {
    intent,
    updates: state_updates.length,
    saved: Object.keys(result.written).length,
    dropped: result.dropped,
    archived: result.archived.length,
    hint: reply.hint?.type ?? null,
    photo: !!photo,
    ms: Date.now() - started,
  });
  return answer(200, {
    mode: "ai",
    intent,
    reply,
    docs: result.written,
    archived: result.archived,
    deadlines: deadlinesFor(docs.calendar_context, result.written, context.now.date),
    free_minutes: context.free_minutes_until_next_event,
  });
}
