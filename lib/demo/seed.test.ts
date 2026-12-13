import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listItems, MEMORY_DOCS } from "@/lib/memory/docs";
import { DOC_SCHEMAS } from "@/lib/memory/schema";
import { learn } from "@/lib/learning";
import { parseDocs } from "@/lib/memory/schema";
import { localDate, resolveSeed, seedEvents } from "./seed";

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

  it("keeps only seed events that look like events, with their times resolved", () => {
    expect(
      seedEvents(
        {
          events: [
            { type: "hint_shown", hint_type: "restock", at: "@hours:-2" },
            { type: "capture", at: "@hours:-1" },
            { type: "learned_accepted", at: "@hours:-1" },
            { type: "capture", at: "ayer" },
            "capture",
          ],
        },
        NOW,
      ),
    ).toEqual([
      { type: "hint_shown", hint_type: "restock", at: new Date(NOW.getTime() - 2 * 3_600_000).toISOString() },
      { type: "capture", hint_type: null, at: new Date(NOW.getTime() - 3_600_000).toISOString() },
    ]);
    expect(seedEvents({ docs: {} }, NOW)).toEqual([]);
  });
});

describe.each(["es", "en"])("public/demo/seed.%s.json", (locale) => {
  const raw = JSON.parse(readFileSync(`public/demo/seed.${locale}.json`, "utf8"));
  // Late at night and early in the morning too: times wrap around midnight.
  const docs = resolveSeed(raw, new Date(2026, 11, 9, 23, 50));

  it("has every document but learned, each valid and within the 4 KB a row may hold", () => {
    expect(Object.keys(docs).sort()).toEqual(MEMORY_DOCS.filter((doc) => doc !== "learned").sort());
    for (const doc of MEMORY_DOCS.filter((doc) => doc !== "learned")) {
      const parsed = DOC_SCHEMAS[doc].safeParse(docs[doc]);
      expect(parsed.success, `${doc}: ${parsed.error?.message}`).toBe(true);
      expect(new TextEncoder().encode(JSON.stringify(docs[doc])).length, doc).toBeLessThanOrEqual(4096);
    }
  });

  it("has the events Alex's learnings come from: shorter steps proposed, the order of hints in use", () => {
    const now = new Date(2026, 11, 9, 23, 50);
    const events = seedEvents(raw, now);
    expect(events.length).toBe(raw.events.length);
    const loaded = parseDocs(Object.entries(docs).map(([doc, content]) => ({ doc, content }))).docs;
    const learned = learn({ events, docs: loaded, learned: undefined, at: now });
    expect(learned.items.map(({ key, status }) => [key, status])).toEqual([
      ["hint_weights", "active"],
      ["step_minutes", "proposed"],
    ]);
    expect(DOC_SCHEMAS.learned.safeParse(learned).success).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(learned)).length).toBeLessThanOrEqual(4096);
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
