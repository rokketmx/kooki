import { describe, expect, it } from "vitest";
import { hasConsented, PRIVACY_VERSION, savedAnswers } from "./profile";
import { DOC_SCHEMAS, itemPatch, onboardingInput, profileFromOnboarding, profilePatch } from "./schema";

const VALID = {
  display_name: "Lucía",
  adult_confirmed: true,
  focus: ["kids_school", "home", "kids_school"],
  day_start_hour: 7,
  overwhelm: "forgetting",
  sensitive_consent: true,
  privacy_version: PRIVACY_VERSION,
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
    ["no version of the notice", { privacy_version: undefined }],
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

describe("savedAnswers", () => {
  it("reads back what onboarding saved", () => {
    const profile = profileFromOnboarding(onboardingInput.parse(VALID), null);
    expect(savedAnswers(profile)).toEqual({ name: "Lucía", focus: ["kids_school", "home"], dayStart: 7, overwhelm: "forgetting" });
  });

  it("is empty without a profile or with values it doesn't know", () => {
    const empty = { name: "", focus: [], dayStart: null, overwhelm: null };
    expect(savedAnswers(undefined)).toEqual(empty);
    expect(savedAnswers({ display_name: null, focus: ["diet"], day_start_hour: "7", overwhelm: "x" })).toEqual(empty);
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

describe("DOC_SCHEMAS", () => {
  const ID = "6f1c1b7e-0000-4000-8000-000000000001";

  it("accepts the profile onboarding writes", () => {
    const profile = profileFromOnboarding(onboardingInput.parse(VALID), null);
    expect(DOC_SCHEMAS.profile_rules.safeParse(profile).success).toBe(true);
  });

  it("accepts each example document from kooki-memoria", () => {
    const at = "2026-12-08T09:10:00-06:00";
    const examples = {
      groceries: { items: [{ id: ID, name: "Café", purchases: ["2026-11-08"], avg_cycle_days: 14, status: "due_soon" }] },
      household: { chores: [{ id: ID, name: "Ropa", history: [], avg_cycle_days: null, status: "ok" }] },
      family: { members: [{ id: ID, nickname: "Sofi" }] },
      followups: { items: [{ id: ID, topic: "Cotización", contact: null, status: "waiting_reply", created_at: at, next_check_at: at }] },
      nutrition_log: { days: { "2026-12-08": { meals: [{ id: ID, time: "14:10", label: "Chilaquiles", source: "text" }] } } },
      calendar_context: {
        events: [{ id: ID, date: "2026-12-13", start: "09:00", title: "Festival", kind: "school", source: "flyer" }],
        recurring: [{ id: ID, title: "Natación", days: [2, 4], start: "17:00", kind: "activity", leave_minutes: 15, bring: [] }],
      },
      parking_lot: { ideas: [{ id: ID, text: "Una app", created_at: at, review_on: "2026-12-13" }] },
      learned: { items: [{ id: ID, key: "push_hour", value: 21, status: "proposed", evidence: { events: 11 } }] },
    } as const;
    for (const [doc, content] of Object.entries(examples)) {
      expect(DOC_SCHEMAS[doc as keyof typeof examples].safeParse(content).success, doc).toBe(true);
    }
  });

  it.each([
    ["an age in family", "family", { members: [{ id: ID, nickname: "Sofi", age: 7 }] }],
    ["an id that isn't a UUID", "parking_lot", { ideas: [{ id: "1", text: "x", created_at: "2026-12-08T09:10:00Z", review_on: "2026-12-13" }] }],
    ["a blank name", "groceries", { items: [{ id: ID, name: " ", purchases: [], avg_cycle_days: null, status: "ok" }] }],
    ["a time that isn't HH:MM", "nutrition_log", { days: { "2026-12-08": { meals: [{ id: ID, time: "2pm", label: "x", source: "text" }] } } }],
    ["a learning that isn't one of the five", "learned", { items: [{ id: ID, key: "mood", value: "low", status: "active", evidence: {} }] }],
    ["a learned value of the wrong shape", "learned", { items: [{ id: ID, key: "step_minutes", value: 30, status: "active", evidence: {} }] }],
    ["the same learning twice", "learned", {
      items: [
        { id: ID, key: "step_minutes", value: 3, status: "active", evidence: {} },
        { id: ID, key: "step_minutes", value: 3, status: "proposed", evidence: {} },
      ],
    }],
    ["more than 8 contacts in followup_hours", "learned", {
      items: [{ id: ID, key: "followup_hours", value: Object.fromEntries([...Array(9).keys()].map((n) => [`Contacto ${n}`, 24])), status: "active", evidence: {} }],
    }],
  ] as const)("refuses %s", (_case, doc, content) => {
    expect(DOC_SCHEMAS[doc].safeParse(content).success).toBe(false);
  });
});

describe("itemPatch", () => {
  it("takes only the fields that document lets a person correct", () => {
    const patch = itemPatch("followups")!;
    expect(patch.safeParse({ changes: { topic: "Otra" } }).success).toBe(true);
    expect(patch.safeParse({ changes: { status: "done" } }).success).toBe(false);
    expect(patch.safeParse({ changes: {} }).success).toBe(false);
  });

  it("has nothing to edit in learned (it can only be deleted)", () => {
    expect(itemPatch("learned")).toBeNull();
  });
});

describe("profilePatch", () => {
  it("takes some of the onboarding answers and nothing else", () => {
    expect(profilePatch.safeParse({ display_name: "Lu" }).success).toBe(true);
    expect(profilePatch.safeParse({}).success).toBe(false);
    expect(profilePatch.safeParse({ push_enabled: true }).success).toBe(false);
  });

  it("turns fog mode on and off, with a boolean only", () => {
    expect(profilePatch.safeParse({ low_energy: true }).success).toBe(true);
    expect(profilePatch.safeParse({ low_energy: "yes" }).success).toBe(false);
  });
});
