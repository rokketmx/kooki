import { describe, expect, it } from "vitest";
import { speechLang } from "./dictation";

describe("speechLang", () => {
  it("takes the person's own variety of the screen's language", () => {
    expect(speechLang("es", ["en-US", "es-AR"])).toBe("es-AR");
    expect(speechLang("en", ["es-MX", "en-GB"])).toBe("en-GB");
  });

  it("falls back to Mexican Spanish and US English", () => {
    expect(speechLang("es", ["en-US", "es"])).toBe("es-MX");
    expect(speechLang("en", [])).toBe("en-US");
  });
});
