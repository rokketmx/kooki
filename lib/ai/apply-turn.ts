import { z } from "zod";
import { IDEA_WRITTEN_MAX } from "@/lib/memory/schema";
import { resolveDay } from "@/lib/time";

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
const MAX_WORDS = 80;

// What lib/time.ts resolveDay understands.
const SAID_DAY = "today, tomorrow, in_2_days, monday … sunday, the weekday plus _next_week (friday_next_week), december_23";
const MAX_SAID_DAY = 24;
// Whether a day can be read doesn't depend on today: any date does here.
export const readableDay = (said: unknown): boolean =>
  typeof said === "string" && said.length <= MAX_SAID_DAY && resolveDay("2026-01-01", said) !== null;

// The model reads "send her the quote" as if it had been sent, and closes what the person still has to do.
// So it copies their words and names how they said it first, and the code settles what follows from that.
const SAID_AS = ["still_to_do", "already_done", "waiting_for_someone", "they_answered", "other"] as const;
type SaidAs = (typeof SAID_AS)[number];
const DONE_FIELDS = ["done_today", "bought_today", "paid"];
// Words that open by waiting say it themselves ("still waiting on Ana", "sigo esperando a la clínica").
const WAITING = /^(?:(?:i'm|i am|we're|we are|still|estoy|estamos|sigo|seguimos)\s+)*(?:waiting (?:for|on|to hear)|esperando)\b/i;

// "Ya compré jabón de trastes": the model marks some chore as done. Words that open by buying name a product,
// unless it's the shopping itself ("ya compré el súper"), which is a chore.
const BOUGHT = /^(?:(?:(?:i|we)(?:'ve)?\s+)?(?:(?:just|already)\s+)?bought|(?:ya\s+)?(?:compré|compre|compramos))\s+(?!(?:(?:the|some|a|el|la|los|las|un|una|unos|unas)\s+)?(?:s[uú]per(?:\s|$)|mandado|despensa|groceries))(?:(?:the|some|a|el|la|los|las|un|una|unos|unas)\s+)?(?=\S)/i;

function followupStatus(saidAs: SaidAs | undefined, status: unknown): unknown {
  if (saidAs === "still_to_do") return "pending_send";
  if (saidAs === "waiting_for_someone") return "waiting_reply";
  if (saidAs === "they_answered") return "done";
  // Sent: from here on it waits for an answer, unless the person closed it.
  return saidAs === "already_done" && status !== "done" ? "waiting_reply" : status;
}

// "El 30 junta con el contador": the model sometimes turns the number into a weekday nobody said. When the
// words have one bare day number and name no other day, that number is the day.
const WEEKDAY = /^(?:mon|tues|wednes|thurs|fri|satur|sun)day(?:[_ ]next[_ ]week)?$/i;
const NAMES_DAY =
  /lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|(?:mon|tues|wednes|thurs|fri|satur|sun)day|semana|week|hoy|today|tonight|ma[nñ]ana|tomorrow/i;
// "el 30", "the 30th", or the number that opens the words: the model sometimes copies "30 junta …" without "el".
const DAY_NUMBER = /(?:^|(?<![\p{L}\d])el\s+)(\d{1,2})(?![\p{L}\d:%.,]|\s+(?:de|of)\s)|(?<![\p{L}\d])the\s+(\d{1,2})(?:st|nd|rd|th)(?![\p{L}\d])/giu;
function saidDay(day: unknown, words: string | undefined): unknown {
  if (typeof day !== "string" || !words || !WEEKDAY.test(day.trim()) || NAMES_DAY.test(words)) return day;
  const numbers = [...words.trim().matchAll(DAY_NUMBER)].map((match) => match[1] ?? match[2]);
  const said = `day_${numbers[0]}`;
  return numbers.length === 1 && readableDay(said) ? said : day;
}

type Update = { doc: string; op: string; id?: string; words?: string; said_as?: SaidAs; data?: Record<string, unknown> };
function settle({ said_as, ...update }: Update): Omit<Update, "said_as"> {
  const { doc, op } = update;
  if (op === "archive") return update;
  const given = update.data ?? {};
  // What's still to do isn't bought, paid or finished.
  const data =
    said_as === "still_to_do" ? Object.fromEntries(Object.entries(given).filter(([field]) => !DONE_FIELDS.includes(field))) : { ...given };
  if (data.day !== undefined) data.day = saidDay(data.day, update.words);
  const words = (update.words ?? "").normalize("NFC").replaceAll("’", "'");
  if (doc === "household" && said_as === "already_done" && BOUGHT.test(words)) {
    return { doc: "groceries", op: "add", words, data: { name: words.replace(BOUGHT, "").slice(0, 60), bought_today: true } };
  }
  if (doc === "household" && said_as === "already_done") data.done_today = true;
  // What they ran out of, need or ask for goes on the list, also when the model left the field out.
  if (doc === "groceries" && said_as === "still_to_do") data.on_list ??= true;
  // A new item the model left without a name keeps the person's words, instead of being dropped.
  if ((doc === "groceries" || doc === "household") && op === "add" && !data.name && update.words) data.name = update.words.slice(0, 60);
  if (doc !== "followups") return { ...update, data };
  // Something with a day and a time belongs in the calendar, where clashes are seen.
  if (op === "add" && said_as !== "already_done" && data.start !== undefined && readableDay(data.day)) {
    return { doc: "calendar_context", op, data: { title: data.topic ?? update.words, kind: "meeting", day: data.day, start: data.start } };
  }
  const waiting = said_as !== "they_answered" && WAITING.test((update.words ?? "").replaceAll("’", "'"));
  const status = followupStatus(waiting ? "waiting_for_someone" : said_as, data.status);
  return { ...update, data: { ...data, ...(status !== undefined && { status }) } };
}

// Over MAX_UPDATES is cut down, not refused (kooki-memoria: "más de 8 operaciones → recortado").
export const stateUpdate = z
  .object({
    doc: z.string(),
    op: z.string(),
    id: z.string().max(64).optional(),
    words: z
      .string()
      .transform((words) => words.trim().slice(0, MAX_WORDS))
      .optional()
      .catch(undefined),
    said_as: z.enum(SAID_AS).optional().catch(undefined),
    data: z.record(z.string(), z.unknown()).optional(),
  })
  // A day the code can't read would drop the event while the reply says it was noted. Refused here, the
  // model gets its one retry (lib/ai/bedrock.ts), and after that the raw text is kept instead.
  .superRefine(({ doc, data }, ctx) => {
    if (doc !== "calendar_context") return;
    for (const field of ["day", "payment_due"]) {
      const said = data?.[field];
      if (said === undefined || readableDay(said)) continue;
      ctx.addIssue({ code: "custom", path: ["data", field], message: `Write it as one of: ${SAID_DAY}` });
    }
  })
  .transform(settle);

const nextAction = z.object({
  title: z.string().trim().min(1).max(120),
  minutes: z.number().int().min(1).max(240),
});

const assistantReply = z.object({
  text: z.string().trim().min(1).max(MAX_REPLY),
  hint_id: z.string().max(8).nullish(),
  question: z.string().trim().min(1).max(200).nullish(),
  next_action: nextAction.nullish(),
});

// The model sometimes files everything and forgets to answer. What it filed is good, so it's kept: the text
// stays empty and the Now Card says "Noted" by itself. With nothing filed, an answer is all there is.
export const applyTurnOutput = z
  .object({
    intent: z.enum(INTENTS),
    state_updates: z
      .array(stateUpdate)
      .max(40)
      .transform((list) => list.slice(0, MAX_UPDATES)),
    assistant_reply: assistantReply.default({ text: "" }),
  })
  .superRefine(({ state_updates, assistant_reply }, ctx) => {
    if (!assistant_reply.text && state_updates.length === 0) ctx.addIssue({ code: "custom", path: ["assistant_reply"], message: "Required" });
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
    required: ["intent", "things", "state_updates", "assistant_reply"],
    properties: {
      intent: { type: "string", enum: [...INTENTS] },
      things: {
        type: "array",
        maxItems: MAX_UPDATES,
        items: str(80),
        description: "First, every separate thing the message says, copied in order, also what <memory> already has. A plain question or a greeting isn't one.",
      },
      state_updates: {
        type: "array",
        maxItems: MAX_UPDATES,
        description: "One entry for each of things, in the same order.",
        items: {
          type: "object",
          required: ["words", "said_as", "doc", "op", "id"],
          properties: {
            words: str(MAX_WORDS, "Only the part of the message about this one thing, copied. For a photo, what it shows."),
            said_as: {
              type: "string",
              enum: [...SAID_AS],
              description:
                'still_to_do: an order, a wish or a plan ("send the quote", "mándale", "wash the car", "lava los trastes", "paga la luz", "I have to"). already_done: the person says they did it ("I sent it", "ya pagué", "I had lunch"). waiting_for_someone: "I\'m waiting for their reply", "waiting to hear back", "sigo esperando". they_answered: "she replied", "ya me contestó".',
            },
            doc: { type: "string", enum: [...MODEL_DOCS] },
            op: { type: "string", enum: ["add", "update", "archive"] },
            id: str(64, 'For update and archive: the id of that item, copied from <memory>. For add: "new".'),
            data: {
              type: "object",
              properties: {
                name: str(60, 'groceries, household: always for an add. Only the product or the chore ("Jabón de trastes", "Pagar la luz")'),
                on_list: { type: "boolean", description: "groceries: they ran out of it, need it or ask to buy it" },
                bought_today: { type: "boolean", description: "groceries: the person says they bought it" },
                done_today: { type: "boolean", description: 'household: the person says they did it ("ya lavé"), never an order ("lava la ropa")' },
                nickname: str(30, "family: nickname only"),
                topic: str(80, "followups"),
                contact: str(60, "followups: company or role, not a full personal name"),
                status: { type: "string", enum: ["pending_send", "waiting_reply", "done"], description: "followups: pending_send when they ask for it to be sent; waiting_reply only when they say it was sent; done when it's closed" },
                label: str(60, "nutrition_log: what was eaten"),
                time: str(5, "nutrition_log, HH:MM; omit for now"),
                kcal_est: { type: "integer", description: "nutrition_log, only in calories mode" },
                title: str(80, "calendar_context"),
                kind: { type: "string", enum: ["meal", "meeting", "social", "school", "activity", "other"] },
                day: str(MAX_SAID_DAY, `calendar_context, or any call or meeting: its day, as said. ${SAID_DAY}`),
                start: str(5, "calendar_context, or any call or meeting: its time, HH:MM"),
                repeat_days: {
                  type: "array",
                  items: { type: "integer", minimum: 1, maximum: 7 },
                  description: "calendar_context: weekdays for a weekly event (1 = Monday)",
                },
                leave_minutes: { type: "integer", minimum: 0, maximum: 180 },
                bring: { type: "array", items: str(40), maxItems: 10 },
                member_id: str(36, "calendar_context: a family member id from <memory>"),
                payment_amount: { type: "number", minimum: 0, maximum: 20000, description: "calendar_context: amount to pay for the event" },
                payment_due: str(MAX_SAID_DAY, `calendar_context: the last day to pay, as said. ${SAID_DAY}`),
                paid: { type: "boolean", description: "calendar_context update: the person says they paid the fee of this very event, not another bill" },
                text: str(IDEA_WRITTEN_MAX, "parking_lot: the idea"),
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
          hint_id: str(8, "One id from <hints>, always together with question, or omit both"),
          question: str(200, "One short question about the chosen hint; required with hint_id"),
          next_action: {
            type: "object",
            description: "The one next step, also when there is a question",
            required: ["title", "minutes"],
            properties: { title: str(120), minutes: { type: "integer", minimum: 1, maximum: 240 } },
          },
        },
      },
    },
  },
};
