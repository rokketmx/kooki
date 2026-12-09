import { z } from "zod";

// The apply_turn tool (kooki-memoria): what the model may hand back. This is the shape only; every
// state_update is checked again, doc by doc, in lib/memory/apply.ts before anything is written.

// Documents the model may touch. learned and the rest of profile_rules stay out.
export const MODEL_DOCS = [
  "groceries",
  "household",
  "family",
  "followups",
  "nutrition_log",
  "calendar_context",
  "parking_lot",
  "profile_rules",
] as const;
export type ModelDoc = (typeof MODEL_DOCS)[number];

const INTENTS = [
  "groceries",
  "household",
  "school",
  "followup",
  "nutrition",
  "idea",
  "calendar",
  "breakdown",
  "chat",
] as const;

const MAX_UPDATES = 8;
const MAX_REPLY = 400;

// Over MAX_UPDATES is cut down, not refused (kooki-memoria: "más de 8 operaciones → recortado").
export const stateUpdate = z.object({
  doc: z.string(),
  op: z.string(),
  id: z.string().max(64).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

const nextAction = z.object({
  title: z.string().trim().min(1).max(120),
  minutes: z.number().int().min(1).max(240),
});

export const applyTurnOutput = z.object({
  intent: z.enum(INTENTS),
  state_updates: z
    .array(stateUpdate)
    .max(40)
    .transform((list) => list.slice(0, MAX_UPDATES)),
  assistant_reply: z.object({
    text: z.string().trim().min(1).max(MAX_REPLY),
    hint_id: z.string().max(8).nullish(),
    question: z.string().trim().min(1).max(200).nullish(),
    next_action: nextAction.nullish(),
  }),
});
export type ApplyTurnOutput = z.infer<typeof applyTurnOutput>;
export type StateUpdate = ApplyTurnOutput["state_updates"][number];

// The JSON schema the model sees. `data` lists every field any document takes; lib/memory/apply.ts
// keeps only the ones that belong to the update's document.
const str = (maxLength: number, description?: string) => ({ type: "string", maxLength, ...(description && { description }) });

export const APPLY_TURN_TOOL = {
  name: "apply_turn",
  description: "Record what the person said in their memory and answer them. Always call this tool.",
  inputSchema: {
    type: "object",
    required: ["intent", "state_updates", "assistant_reply"],
    properties: {
      intent: { type: "string", enum: [...INTENTS] },
      state_updates: {
        type: "array",
        maxItems: MAX_UPDATES,
        items: {
          type: "object",
          required: ["doc", "op"],
          properties: {
            doc: { type: "string", enum: [...MODEL_DOCS] },
            op: { type: "string", enum: ["add", "update", "archive"] },
            id: str(64, "For update and archive: the id of an existing item in <memory>. Never for add."),
            data: {
              type: "object",
              properties: {
                name: str(60, "groceries, household"),
                on_list: { type: "boolean", description: "groceries: needs buying" },
                bought_today: { type: "boolean", description: "groceries: bought today" },
                done_today: { type: "boolean", description: "household: done today" },
                nickname: str(30, "family: nickname only"),
                topic: str(80, "followups"),
                contact: str(60, "followups: company or role, not a full personal name"),
                status: { type: "string", enum: ["pending_send", "waiting_reply", "done"], description: "followups" },
                label: str(60, "nutrition_log: what was eaten"),
                time: str(5, "nutrition_log, HH:MM; omit for now"),
                kcal_est: { type: "integer", description: "nutrition_log, only in calories mode" },
                title: str(80, "calendar_context"),
                kind: { type: "string", enum: ["meal", "meeting", "social", "school", "activity", "other"] },
                date: str(10, "calendar_context, YYYY-MM-DD, only when the person gave an exact date"),
                in_days: { type: "integer", minimum: 0, maximum: 60, description: "calendar_context: days from today" },
                weekday: { type: "integer", minimum: 1, maximum: 7, description: "calendar_context: next such weekday, 1 = Monday" },
                start: str(5, "calendar_context, HH:MM"),
                repeat_days: {
                  type: "array",
                  items: { type: "integer", minimum: 1, maximum: 7 },
                  description: "calendar_context: weekdays for a weekly event (1 = Monday)",
                },
                leave_minutes: { type: "integer", minimum: 0, maximum: 180 },
                bring: { type: "array", items: str(40), maxItems: 10 },
                member_id: str(36, "calendar_context: a family member id from <memory>"),
                payment_amount: { type: "number", minimum: 0, maximum: 20000, description: "calendar_context: amount to pay for the event" },
                payment_due_in_days: { type: "integer", minimum: 0, maximum: 60, description: "calendar_context: pay within these days from today" },
                payment_due_weekday: { type: "integer", minimum: 1, maximum: 7, description: "calendar_context: pay by the next such weekday, 1 = Monday" },
                payment_due_date: str(10, "calendar_context, YYYY-MM-DD, only when the person gave an exact due date"),
                paid: { type: "boolean", description: "calendar_context update: the person says they paid" },
                text: str(280, "parking_lot: the idea"),
                low_energy: { type: "boolean", description: "profile_rules: the person says they're drained" },
              },
            },
          },
        },
      },
      assistant_reply: {
        type: "object",
        required: ["text"],
        properties: {
          text: str(MAX_REPLY),
          hint_id: str(8, "One id from <hints>, or omit"),
          question: str(200, "At most one question, about the chosen hint"),
          next_action: {
            type: "object",
            required: ["title", "minutes"],
            properties: { title: str(120), minutes: { type: "integer", minimum: 1, maximum: 240 } },
          },
        },
      },
    },
  },
};
