import { describe, expect, it } from "vitest";
import { hasConsented, PRIVACY_VERSION } from "./profile";
import { onboardingInput, profileFromOnboarding } from "./schema";

const VALID = {
  display_name: "Lucía",
  adult_confirmed: true,
  focus: ["kids_school", "home", "kids_school"],
  day_start_hour: 7,
  overwhelm: "forgetting",
  sensitive_consent: true,
  tz: "America/Mexico_City",
  locale: "es",
};

describe("onboardingInput", () => {
  it("accepts the six cards and drops repeated choices", () => {
    const parsed = onboardingInput.parse(VALID);
    expect(parsed.focus).toEqual(["kids_school", "home"]);
  });

  it("accepts every skippable card skipped", () => {
    const skipped = { ...VALID, display_name: null, focus: [], day_start_hour: null, overwhelm: null };
    expect(onboardingInput.safeParse(skipped).success).toBe(true);
  });

  it.each([
    ["no 18+ confirmation (B2)", { adult_confirmed: false }],
    ["no consent (B6)", { sensitive_consent: false }],
    ["a name over 30 characters", { display_name: "x".repeat(31) }],
    ["a blank name", { display_name: "   " }],
    ["a name with control characters", { display_name: "Lu\u0000cía" }],
    ["an unknown focus", { focus: ["diet"] }],
    ["a start hour off the list", { day_start_hour: 5 }],
    ["an unknown time zone", { tz: "Mars/Olympus" }],
    ["an unknown locale", { locale: "fr" }],
    ["extra fields the server sets itself", { sensitive_consent_at: "2020-01-01T00:00:00Z" }],
  ])("refuses %s", (_case, change) => {
    expect(onboardingInput.safeParse({ ...VALID, ...change }).success).toBe(false);
  });
});

describe("profileFromOnboarding", () => {
  const input = onboardingInput.parse(VALID);

  it("fills the profile with calm defaults and no consent fields (those live in public.consents)", () => {
    const profile = profileFromOnboarding(input, null);
    expect(profile).toMatchObject({
      display_name: "Lucía",
      focus: ["kids_school", "home"],
      nutrition_mode: "meals",
      kcal_goal: null,
      push_enabled: false,
      push_hour: 7,
      tz: "America/Mexico_City",
    });
    expect(Object.keys(profile).filter((key) => key.endsWith("_at") || key === "privacy_version")).toEqual([]);
  });

  it("keeps settings made elsewhere when onboarding runs again", () => {
    const profile = profileFromOnboarding(input, { nutrition_mode: "calories", push_enabled: true });
    expect(profile).toMatchObject({ nutrition_mode: "calories", push_enabled: true, display_name: "Lucía" });
  });
});

describe("hasConsented", () => {
  const current = { adult_confirmed_at: "x", sensitive_consent_at: "x", privacy_version: PRIVACY_VERSION };

  it("is true for both consents on the current notice", () => {
    expect(hasConsented(current)).toBe(true);
  });

  it.each([
    ["no row", null],
    ["consent for an older notice", { ...current, privacy_version: "old" }],
    ["no 18+ confirmation", { ...current, adult_confirmed_at: null }],
  ])("is false for %s", (_case, consent) => {
    expect(hasConsented(consent)).toBe(false);
  });
});
