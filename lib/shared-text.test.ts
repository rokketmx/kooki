import { describe, expect, it } from "vitest";
import { MAX_INPUT } from "@/lib/capture";
import { sharedText } from "./shared-text";

const params = (query: Record<string, string>) => new URLSearchParams(query);

describe("sharedText", () => {
  it("takes a WhatsApp message as it came", () => {
    expect(sharedText(params({ text: "  Festival el viernes, cuota $150  " }))).toBe("Festival el viernes, cuota $150");
  });

  it("joins title, text and link once each", () => {
    expect(sharedText(params({ title: "Circular", text: "Festival el viernes", url: "https://school.example/c" }))).toBe(
      "Circular\nFestival el viernes\nhttps://school.example/c",
    );
    expect(sharedText(params({ text: "Mira https://school.example/c", url: "https://school.example/c" }))).toBe("Mira https://school.example/c");
  });

  it("is empty with nothing shared, and never longer than a capture", () => {
    expect(sharedText(params({}))).toBe("");
    expect(sharedText(params({ text: "a".repeat(MAX_INPUT + 50) }))).toHaveLength(MAX_INPUT);
  });
});
