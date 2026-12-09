import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listItems, MEMORY_DOCS } from "@/lib/memory/docs";
import { DOC_SCHEMAS } from "@/lib/memory/schema";
import { localDate, resolveSeed } from "./seed";

// Wednesday 9 Dec 2026, 15:00 local time.
const NOW = new Date(2026, 11, 9, 15, 0);

describe("resolveSeed", () => {
  const seed = (docs: unknown) => resolveSeed({ docs }, NOW);

  it("turns each token into a date relative to now, keys included", () => {
    const out = seed({
      parking_lot: { a: "@days:-16", b: "@weekday:5", c: "@weekday:3", d: "@minutes:25", e: "@hours:-26", f: "texto" },
      nutrition_log: { days: { "@days:0": {} } },
    });
    expect(out.parking_lot).toEqual({
      a: "2026-11-23",
      b: "2026-12-11",
      c: "2026-12-09",
      d: "15:25",
      e: new Date(NOW.getTime() - 26 * 3_600_000).toISOString(),
      f: "texto",
    });
    expect(Object.keys(out.nutrition_log!.days as object)).toEqual([localDate(NOW)]);
  });

  it("leaves an out-of-range token as text instead of an invalid date", () => {
    expect(seed({ parking_lot: { a: "@days:99999999999" } }).parking_lot).toEqual({ a: "@days:99999999999" });
  });

  it("drops documents it doesn't know", () => {
    expect(seed({ secrets: { a: 1 } })).toEqual({});
  });
});

describe.each(["es", "en"])("public/demo/seed.%s.json", (locale) => {
  const raw = JSON.parse(readFileSync(`public/demo/seed.${locale}.json`, "utf8"));
  // Late at night and early in the morning too: times wrap around midnight.
  const docs = resolveSeed(raw, new Date(2026, 11, 9, 23, 50));

  it("has all nine documents, each valid and within the 4 KB a row may hold", () => {
    expect(Object.keys(docs).sort()).toEqual([...MEMORY_DOCS].sort());
    for (const doc of MEMORY_DOCS) {
      const parsed = DOC_SCHEMAS[doc].safeParse(docs[doc]);
      expect(parsed.success, `${doc}: ${parsed.error?.message}`).toBe(true);
      expect(new TextEncoder().encode(JSON.stringify(docs[doc])).length, doc).toBeLessThanOrEqual(4096);
    }
  });

  it("speaks the language of its locale and keeps only nicknames for the kids", () => {
    expect(docs.profile_rules?.locale).toBe(locale);
    expect(listItems("family", docs.family!).map((m) => Object.keys(m).sort())).toEqual([
      ["id", "nickname"],
      ["id", "nickname"],
    ]);
  });
});

it("the two seeds share their ids, so a demo looks the same in both languages", () => {
  const ids = (locale: string) =>
    JSON.stringify(JSON.parse(readFileSync(`public/demo/seed.${locale}.json`, "utf8"))).match(/[0-9a-f]{8}-[0-9a-f-]{27}/g);
  expect(ids("es")).toEqual(ids("en"));
});
