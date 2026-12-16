import { z } from "zod";
import { routing } from "@/i18n/routing";
import { HINT_TYPES } from "@/lib/hint-types";
import { EDITABLE, EDIT_MAX, MEMORY_DOCS, type ItemDoc, type MemoryDoc } from "./docs";
import { DAY_START_HOURS, FOCUS, OVERWHELM } from "./profile";

// Source of truth for the memory documents (the kooki-memoria skill mirrors it).
// Server-side: the browser reads profile values through ./profile and document layouts through ./docs.

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const timeZone = z.string().min(1).max(64).refine(isTimeZone);
// No control or invisible formatting characters, except the joiners inside emoji like 👨‍👩‍👧.
const NO_CONTROL = /^(?=.*[^\p{C}\s])(?:[^\p{C}]|[\u200C\u200D])+$/u;
export const text = (max: number) => z.string().trim().min(1).max(max).regex(NO_CONTROL);
// A parked idea holds 400 characters. What kooki writes there itself (from the model, or a long capture
// in pieces) stays at 350, so the person always has room to correct it in "Mi memoria".
const IDEA_MAX = 400;
export const IDEA_WRITTEN_MAX = 350;
const displayName = text(30).nullable();
const focusList = z
  .array(z.enum(FOCUS))
  .max(FOCUS.length)
  .transform((list) => [...new Set(list)]);
const dayStartHour = z
  .number()
  .int()
  .refine((hour) => (DAY_START_HOURS as readonly number[]).includes(hour))
  .nullable();

// The version of the privacy notice the page showed. The route refuses any but the current one.
const noticeVersion = z.string().min(1).max(32);

// Cards B1–B6 (USER-FLOWS §4). A skipped card arrives as null (B3: an empty list).
// B2 and B6 can't be skipped: both must be literally true. Their timestamps are never input.
export const onboardingInput = z.strictObject({
  display_name: displayName,
  adult_confirmed: z.literal(true),
  focus: focusList,
  day_start_hour: dayStartHour,
  overwhelm: z.enum(OVERWHELM).nullable(),
  sensitive_consent: z.literal(true),
  privacy_version: noticeVersion,
  tz: timeZone,
  locale: z.enum(routing.locales),
});
export type OnboardingInput = z.infer<typeof onboardingInput>;

// B6 again, for someone who already has a profile, when the privacy notice changes.
export const consentRenewal = z.strictObject({ sensitive_consent: z.literal(true), privacy_version: noticeVersion });

type Json = Record<string, unknown>;

// The profile_rules document after onboarding. The consents themselves live in public.consents
// (lib/consent/record.ts). Fields set elsewhere (nutrition mode, push, learned values) are kept when
// someone goes through onboarding again; the first time they get their defaults.
export function profileFromOnboarding(input: OnboardingInput, current: Json | null): Json {
  return {
    nutrition_mode: "meals",
    kcal_goal: null,
    meal_gap_hours: 5,
    followup_hours: 36,
    push_enabled: false,
    push_hour: input.day_start_hour ?? 8,
    low_energy: false,
    ...current,
    display_name: input.display_name,
    focus: input.focus,
    day_start_hour: input.day_start_hour,
    overwhelm: input.overwhelm,
    locale: input.locale,
    tz: input.tz,
  };
}

// The answers a person can change later from settings (the same cards; consents stay in public.consents),
// fog mode and whether meals carry an estimate of calories.
export const profilePatch = z
  .strictObject({
    display_name: displayName,
    focus: focusList,
    day_start_hour: dayStartHour,
    overwhelm: z.enum(OVERWHELM).nullable(),
    // Fog mode (USER-FLOWS I8), from the switch on the main screen.
    low_energy: z.boolean(),
    // Calories, from the switch in Settings: off ("meals") unless the person turns them on.
    nutrition_mode: z.enum(["meals", "calories"]),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0);

// ---- Documents (kooki-memoria references/schemas.md). Strict: an unknown field is refused, so the
// model, or anyone, can't slip extra data in (family keeps nicknames only).

const id = z.uuid();
const day = z.iso.date();
const clock = z.iso.time({ precision: -1 });
const instant = z.iso.datetime({ offset: true });
const cycleDays = z.number().int().min(1).max(365).nullable();
const MAX_ITEMS = 50;
const list = <T extends z.ZodType>(item: T) => z.array(item).max(MAX_ITEMS);

const profileRules = z.strictObject({
  display_name: displayName,
  focus: focusList,
  day_start_hour: dayStartHour,
  overwhelm: z.enum(OVERWHELM).nullable(),
  nutrition_mode: z.enum(["meals", "calories"]),
  kcal_goal: z.number().int().min(800).max(5000).nullable(),
  meal_gap_hours: z.number().int().min(2).max(12),
  followup_hours: z.number().int().min(1).max(336),
  locale: z.enum(routing.locales),
  tz: timeZone,
  push_enabled: z.boolean(),
  push_hour: z.number().int().min(0).max(23),
  low_energy: z.boolean(),
  last_seen_at: instant.optional(),
});

const groceries = z.strictObject({
  items: list(
    z.strictObject({
      id,
      name: text(60),
      purchases: z.array(day).max(20),
      avg_cycle_days: cycleDays,
      status: z.enum(["ok", "due_soon", "on_list"]),
    }),
  ),
});

const household = z.strictObject({
  chores: list(
    z.strictObject({
      id,
      name: text(60),
      history: z.array(day).max(20),
      avg_cycle_days: cycleDays,
      status: z.enum(["ok", "due_soon"]),
    }),
  ),
});

const family = z.strictObject({
  members: z.array(z.strictObject({ id, nickname: text(30) })).max(10),
});

const followups = z.strictObject({
  items: list(
    z.strictObject({
      id,
      topic: text(80),
      contact: text(60).nullable(),
      status: z.enum(["pending_send", "waiting_reply", "done"]),
      created_at: instant,
      next_check_at: instant,
      // When it was marked done, set by the code (lib/memory/apply.ts): what followup_hours learns from.
      done_at: instant.optional(),
    }),
  ),
});

// A photo kept in the private bucket (lib/photos/store.ts). Only the server sets it.
const photoKey = z.string().regex(/^photos\/[0-9a-f-]{36}\.jpg$/);

const meal = z.strictObject({
  id,
  time: clock,
  label: text(60),
  source: z.enum(["text", "voice", "photo", "shared"]),
  photo_key: photoKey.optional(),
  kcal_est: z.number().int().min(0).max(5000).optional(),
});

const nutritionLog = z.strictObject({
  days: z
    .record(day, z.strictObject({ meals: z.array(meal).max(10) }))
    .refine((days) => Object.keys(days).length <= 7),
});

const KIND = z.enum(["meal", "meeting", "social", "school", "activity", "other"]);
const bring = z.array(text(40)).max(10);

const calendarContext = z.strictObject({
  events: list(
    z.strictObject({
      id,
      date: day,
      start: clock.nullable(),
      title: text(80),
      kind: KIND,
      member_id: id.optional(),
      bring: bring.optional(),
      payment: z
        .strictObject({ amount: z.number().min(0).max(100_000), due: day, paid: z.boolean() })
        .optional(),
      source: z.enum(["text", "voice", "flyer", "shared"]),
      photo_key: photoKey.optional(),
    }),
  ),
  recurring: list(
    z.strictObject({
      id,
      title: text(80),
      days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
      start: clock,
      kind: KIND,
      member_id: id.optional(),
      leave_minutes: z.number().int().min(0).max(180),
      bring,
      status: z.enum(["proposed", "active"]).optional(),
    }),
  ),
});

const parkingLot = z.strictObject({
  ideas: list(z.strictObject({ id, text: text(IDEA_MAX), created_at: instant, review_on: day })),
});

// "Lo que aprendí de ti" (lib/learning.ts). Only server code (or the demo, in the browser) computes it;
// the model never writes it. A forgotten item keeps no value; `since` marks a reset: what came before
// it isn't learned from again. `computed_on` (the person's local date) keeps it to one run a day.
const LEARNED_STATUS = z.enum(["proposed", "active", "forgotten"]);
const learnedBase = {
  id,
  status: LEARNED_STATUS,
  evidence: z.record(z.string().max(30), z.number()),
  updated_at: instant.optional(),
  since: instant.optional(),
};
export const MEAL_SLOTS = ["breakfast", "lunch", "dinner"] as const;
const learnedItem = z.discriminatedUnion("key", [
  z.strictObject({ ...learnedBase, key: z.literal("push_hour"), value: z.number().int().min(0).max(23).nullable() }),
  z.strictObject({ ...learnedBase, key: z.literal("hint_weights"), value: z.partialRecord(z.enum(HINT_TYPES), z.number().min(0).max(1)).nullable() }),
  z.strictObject({ ...learnedBase, key: z.literal("step_minutes"), value: z.number().int().min(1).max(5).nullable() }),
  z.strictObject({ ...learnedBase, key: z.literal("meal_times"), value: z.partialRecord(z.enum(MEAL_SLOTS), clock).nullable() }),
  z.strictObject({
    ...learnedBase,
    key: z.literal("followup_hours"),
    // At most the 8 contacts lib/learning.ts keeps.
    value: z
      .record(text(60), z.number().int().min(1).max(336))
      .refine((value) => Object.keys(value).length <= 8)
      .nullable(),
  }),
]);
const learned = z.strictObject({
  // One item per kind of learning.
  items: z
    .array(learnedItem)
    .max(10)
    .refine((items) => new Set(items.map((item) => item.key)).size === items.length),
  computed_on: day.optional(),
});

export const DOC_SCHEMAS = {
  profile_rules: profileRules,
  groceries,
  household,
  family,
  followups,
  nutrition_log: nutritionLog,
  calendar_context: calendarContext,
  parking_lot: parkingLot,
  learned,
} satisfies Record<MemoryDoc, z.ZodType>;

// "Mi memoria" → Editar: only the text fields EDITABLE allows for that document; the whole document
// is validated again before it's written.
export function itemPatch(doc: ItemDoc) {
  const fields = EDITABLE[doc];
  if (fields.length === 0) return null;
  const shape = Object.fromEntries(fields.map((field) => [field, z.string().max(EDIT_MAX[field] ?? IDEA_MAX).optional()]));
  return z
    .strictObject({ changes: z.strictObject(shape) })
    .refine(({ changes }) => Object.values(changes).some((value) => value !== undefined));
}

export type DocData = { [K in MemoryDoc]: z.infer<(typeof DOC_SCHEMAS)[K]> };
export type LoadedDocs = Partial<DocData>;

// The person's documents, each validated again: a row someone wrote straight through the Data API that
// doesn't fit its schema is left out (and never handed to the model or the day card).
export function parseDocs(rows: readonly { doc: string; content: unknown }[]): { docs: LoadedDocs; skipped: number } {
  const docs: Record<string, unknown> = {};
  let skipped = 0;
  for (const row of rows) {
    if (!(MEMORY_DOCS as readonly string[]).includes(row.doc)) continue;
    const parsed = DOC_SCHEMAS[row.doc as MemoryDoc].safeParse(row.content);
    if (parsed.success) docs[row.doc] = parsed.data;
    else skipped++;
  }
  return { docs: docs as LoadedDocs, skipped };
}
