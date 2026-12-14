import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import es from "../messages/es.json";
import { pickLocale } from "./pick-locale";

describe("pickLocale", () => {
  it("takes the first preferred language kooki speaks", () => {
    expect(pickLocale(["es-MX", "en-US"])).toBe("es");
    expect(pickLocale(["fr-FR", "EN-gb"])).toBe("en");
  });
  it("falls back to English", () => {
    expect(pickLocale(["fr-FR"])).toBe("en");
    expect(pickLocale([])).toBe("en");
  });
  it("lets the language last used here go first, and ignores an empty or unknown one", () => {
    expect(pickLocale(["es", "en-US"])).toBe("es");
    expect(pickLocale(["", "es-MX"])).toBe("es");
    expect(pickLocale(["xx", "es-MX"])).toBe("es");
  });
});

function keys(messages: object, prefix = ""): string[] {
  return Object.entries(messages).flatMap(([key, value]) =>
    typeof value === "object" && value !== null ? keys(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

describe("messages", () => {
  it("has the same keys in every language", () => {
    expect(keys(es).sort()).toEqual(keys(en).sort());
  });
});

// Every (hint type, evidence doc) pair lib/proactive.ts produces needs a "Why?" line in both languages.
const EVIDENCE = [
  ["restock", "groceries"],
  ["chore_due", "household"],
  ["schedule_clash", "calendar_context"],
  ["followup_due", "followups"],
  ["meal_gap", "nutrition_log"],
  ["meal_gap", "calendar_context"],
  ["meal_gap", "learned"],
  ["idea_review", "parking_lot"],
  ["payment_due", "calendar_context"],
  ["school_prep", "calendar_context"],
] as const;

describe("Why? evidence", () => {
  it("has a template for every hint and document", () => {
    for (const messages of [es, en]) {
      const evidence = messages.Capture.evidence as Record<string, Record<string, string>>;
      for (const [type, doc] of EVIDENCE) expect(evidence[type]?.[doc], `${type}.${doc}`).toEqual(expect.any(String));
    }
  });
});
