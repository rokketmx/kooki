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
