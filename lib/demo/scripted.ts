import { z } from "zod";
import { applyTurnOutput, stateUpdate, type ApplyTurnOutput, type ModelDoc } from "@/lib/ai/apply-turn";
import type { Step } from "@/lib/breakdown";
import type { ApplyContext } from "@/lib/memory/apply";
import { ARCHIVE_DOCS, type ArchivedItem } from "@/lib/memory/archive";
import { MEMORY_DOCS } from "@/lib/memory/docs";
import type { LoadedDocs } from "@/lib/memory/schema";
import { HINT_TYPES } from "@/lib/hint-types";
import { turnContext, type Hint } from "@/lib/proactive";
import { applyUpdates, cleanReply, deadlinesFor, parkedUpdate, type Deadline, type Reply } from "@/lib/turn-result";
import { followupHoursFor } from "@/lib/learning";

// The demo's scripted replies (ARCHITECTURE §6, skill modo-demo). When the model, the backend or a cap
// says no, the browser plays one of these through the same steps as the server: the updates go through
// applyUpdates, the question needs a hint the code computed, and the dates come from the code. The
// demo never shows an error.

const DEMO_SAMPLES = ["flyer", "meal"] as const;
export type DemoSample = (typeof DEMO_SAMPLES)[number];

// What /api/demo/turn answers with mode "ai", and what a scripted reply gives the browser.
export type DemoTurn = {
  reply: Reply;
  docs: Partial<Record<ModelDoc, unknown>>;
  archived: ArchivedItem[];
  deadlines: Deadline[];
  free_minutes: number;
};

// The server's answer is checked before the Now Card shows it; anything off plays a scripted reply.
// The documents are checked again with DOC_SCHEMAS where the browser stores them.
const demoTurnAnswer = z.object({
  mode: z.literal("ai"),
  reply: z.object({
    text: z.string().min(1).max(400),
    question: z.string().max(200).nullable(),
    next_action: z.object({ title: z.string().min(1).max(120), minutes: z.number().int().min(1).max(240) }).nullable(),
    hint: z
      .object({
        id: z.string().max(8),
        type: z.enum(HINT_TYPES),
        evidence: z.array(z.object({ doc: z.enum(MEMORY_DOCS), id: z.string().optional(), fields: z.record(z.string(), z.union([z.string(), z.number()])) })),
      })
      .nullable(),
  }),
  docs: z.record(z.string(), z.unknown()),
  archived: z.array(z.object({ doc: z.enum(ARCHIVE_DOCS), place: z.string().max(16), item: z.looseObject({ id: z.string() }) })),
  deadlines: z.array(
    z.object({
      kind: z.enum(["payment", "bring"]),
      title: z.string(),
      date: z.iso.date(),
      in_days: z.number().int(),
      amount: z.number().optional(),
      bring: z.string().optional(),
    }),
  ),
  free_minutes: z.number(),
});

export function readDemoAnswer(body: unknown): DemoTurn | null {
  const parsed = demoTurnAnswer.safeParse(body);
  if (!parsed.success) return null;
  const { reply, docs, archived, deadlines, free_minutes } = parsed.data;
  return { reply, docs, archived, deadlines, free_minutes } as DemoTurn;
}

// Lower case, no accents and straight apostrophes (a phone types ’), so "Leché" and "leche" match the
// same entry.
function normalize(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[\u2018\u2019]/g, "'");
}

const entry = z.strictObject({
  id: z.string().regex(/^[a-z_]+$/),
  // A sample photo of the demo picks its entry; "photo" is for any other photo sent without text.
  sample: z.enum(DEMO_SAMPLES).optional(),
  photo: z.literal(true).optional(),
  match: z.array(z.string().min(3).refine((word) => word === normalize(word))).default([]),
  // The person's own words go to parked ideas, as when the model can't answer.
  park_input: z.literal(true).optional(),
  intent: applyTurnOutput.shape.intent,
  state_updates: z.array(stateUpdate).max(8),
  assistant_reply: z.strictObject({
    text: z.string().min(1).max(400),
    // The question names the hint by type; {field} takes the hint's first evidence field.
    hint_type: z.enum(HINT_TYPES).optional(),
    question: z.string().min(1).max(200).optional(),
    next_action: z.strictObject({ title: z.string().min(1).max(120), minutes: z.number().int().min(1).max(240) }).optional(),
  }),
});
export type ScriptedEntry = z.infer<typeof entry>;
export const scriptedFile = z.strictObject({ es: z.array(entry), en: z.array(entry) });

// "Hazlo más pequeño" when the server can't answer (public/demo/breakdown.json): the same 3 steps for
// any task, fitted to the free time like the model's.
const scriptedStep = z.strictObject({ title: z.string().min(1).max(80), minutes: z.number().int().min(1).max(15) });
export const scriptedSteps = z.strictObject({ es: z.array(scriptedStep).length(3), en: z.array(scriptedStep).length(3) });

// What /api/demo/breakdown answers with mode "ai"; anything off plays the scripted steps.
const demoBreakdownAnswer = z.object({
  mode: z.literal("ai"),
  steps: z.array(z.object({ title: z.string().min(1).max(80), minutes: z.number().int().min(1).max(15) })).length(3),
  fits: z.boolean(),
  free_minutes: z.number().int().min(0),
});

export function readDemoBreakdown(body: unknown): { steps: Step[]; fits: boolean; freeMinutes: number } | null {
  const parsed = demoBreakdownAnswer.safeParse(body);
  return parsed.success ? { steps: parsed.data.steps, fits: parsed.data.fits, freeMinutes: parsed.data.free_minutes } : null;
}

export function pickScripted(entries: readonly ScriptedEntry[], input: { text: string; photo: boolean; sample?: DemoSample }): ScriptedEntry {
  const generic = entries.find((e) => e.id === "generic");
  if (!generic) throw new Error("scripted_generic_missing");
  if (input.sample) return entries.find((e) => e.sample === input.sample) ?? generic;
  if (input.photo && !input.text) return entries.find((e) => e.photo) ?? generic;
  const text = normalize(input.text);
  return entries.find((e) => e.match.some((word) => text.includes(word))) ?? generic;
}

// "{name}" and the like come from the hint's evidence; a question that can't be filled is left out.
function fill(question: string, hint: Hint): string | null {
  const fields = hint.evidence[0]?.fields ?? {};
  let missing = false;
  const filled = question.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = fields[key];
    if (value === undefined) missing = true;
    return String(value ?? "");
  });
  return missing ? null : filled;
}

export function playScripted(entry: ScriptedEntry, input: { text: string; photo: boolean }, docs: LoadedDocs, at: Date): DemoTurn {
  const profile = docs.profile_rules;
  if (!profile) throw new Error("scripted_profile_missing");
  const context = turnContext(docs, at);
  const applyContext: ApplyContext = {
    at,
    now: context.now,
    source: input.photo ? "photo" : "text",
    profile,
    familyIds: new Set((docs.family?.members ?? []).map((member) => member.id)),
    followupHours: followupHoursFor(docs.learned),
  };
  const updates = [...entry.state_updates, ...(entry.park_input && input.text ? [parkedUpdate(input.text)] : [])];
  const result = applyUpdates(updates, applyContext, docs);

  // The question is about the memory as it is now, after this turn: a hint the turn settled is gone.
  const hints = turnContext({ ...docs, ...result.written } as LoadedDocs, at).hints;
  const { hint_type, question, ...reply } = entry.assistant_reply;
  const hint = hint_type ? hints.find((h) => h.type === hint_type) : undefined;
  const asked = hint && question ? fill(question, hint) : null;
  const model: ApplyTurnOutput["assistant_reply"] = { ...reply, hint_id: asked ? hint!.id : null, question: asked };
  return {
    reply: cleanReply(model, hints, null),
    docs: result.written,
    archived: result.archived,
    deadlines: deadlinesFor(docs.calendar_context, result.written, context.now.date),
    free_minutes: context.free_minutes_until_next_event,
  };
}
