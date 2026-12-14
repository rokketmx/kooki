// profile_rules values the browser needs too (no zod here, so it stays out of the client bundle).

// Bump when /privacy changes in substance: everyone is asked for consent again on their next visit.
export const PRIVACY_VERSION = "2026-12-v3";

export const FOCUS = ["work", "groceries", "home", "kids_school", "meals", "ideas"] as const;
export const OVERWHELM = ["long_lists", "starting", "forgetting", "all"] as const;
export const DAY_START_HOURS = [6, 7, 8, 9, 10] as const;

export type Focus = (typeof FOCUS)[number];
export type Overwhelm = (typeof OVERWHELM)[number];

type Json = Record<string, unknown>;

// Capture stays closed until the person's row in public.consents covers the current notice.
export function hasConsented(consent: unknown): boolean {
  if (typeof consent !== "object" || consent === null) return false;
  const c = consent as Json;
  return (
    typeof c.adult_confirmed_at === "string" &&
    typeof c.sensitive_consent_at === "string" &&
    c.privacy_version === PRIVACY_VERSION
  );
}

export function displayName(profile: unknown): string | null {
  if (typeof profile !== "object" || profile === null) return null;
  const name = (profile as Json).display_name;
  return typeof name === "string" && name.length > 0 ? name : null;
}

export function focusOf(profile: unknown): Focus[] {
  if (typeof profile !== "object" || profile === null) return [];
  const focus = (profile as Json).focus;
  return Array.isArray(focus) ? focus.filter((f): f is Focus => (FOCUS as readonly unknown[]).includes(f)) : [];
}

export type SavedAnswers = { name: string; focus: Focus[]; dayStart: number | null; overwhelm: Overwhelm | null };

// The onboarding answers already in profile_rules (cards B1, B3–B5), empty where there are none.
export function savedAnswers(profile: unknown): SavedAnswers {
  const p = (typeof profile === "object" && profile !== null ? profile : {}) as Json;
  return {
    name: displayName(p) ?? "",
    focus: focusOf(p),
    dayStart: typeof p.day_start_hour === "number" ? p.day_start_hour : null,
    overwhelm: (OVERWHELM as readonly unknown[]).includes(p.overwhelm) ? (p.overwhelm as Overwhelm) : null,
  };
}
