import { z } from "zod";
import { routing } from "@/i18n/routing";
import { DAY_START_HOURS, FOCUS, OVERWHELM } from "./profile";

// Source of truth for the memory documents (the kooki-memoria skill mirrors it). H1b: profile_rules.
// Server-side: the browser reads profile values through ./profile.

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// Cards B1–B6 (USER-FLOWS §4). A skipped card arrives as null (B3: an empty list).
// B2 and B6 can't be skipped: both must be literally true. Their timestamps are never input.
export const onboardingInput = z.strictObject({
  display_name: z
    .string()
    .trim()
    .min(1)
    .max(30)
    .regex(/^[^\p{C}]+$/u)
    .nullable(),
  adult_confirmed: z.literal(true),
  focus: z
    .array(z.enum(FOCUS))
    .max(FOCUS.length)
    .transform((list) => [...new Set(list)]),
  day_start_hour: z
    .number()
    .int()
    .refine((hour) => (DAY_START_HOURS as readonly number[]).includes(hour))
    .nullable(),
  overwhelm: z.enum(OVERWHELM).nullable(),
  sensitive_consent: z.literal(true),
  tz: z.string().min(1).max(64).refine(isTimeZone),
  locale: z.enum(routing.locales),
});
export type OnboardingInput = z.infer<typeof onboardingInput>;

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
