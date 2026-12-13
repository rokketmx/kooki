import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DocData } from "./memory/schema";

const writeDoc = vi.fn();
vi.mock("@/lib/memory/write", () => ({ writeDoc }));

const { refreshLearned } = await import("./learned-store");

// Sunday 13 Dec 2026, 20:00 in Mexico City.
const AT = new Date("2026-12-14T02:00:00Z");
const PROFILE: DocData["profile_rules"] = {
  display_name: null, focus: [], day_start_hour: 7, overwhelm: null, nutrition_mode: "meals", kcal_goal: null,
  meal_gap_hours: 5, followup_hours: 36, locale: "es", tz: "America/Mexico_City", push_enabled: false, push_hour: 8, low_energy: false,
};
const day = (n: number) => new Date(AT.getTime() - n * 86_400_000).toISOString();
const EVENTS = [12, 10, 8, 6, 4, 1].flatMap((n) => [
  { type: "breakdown_requested", hint_type: null, at: day(n) },
  { type: "breakdown_first_step_only", hint_type: null, at: day(n) },
]);

const query = { table: "", since: "" };
const db = {
  from: (table: string) => {
    query.table = table;
    return {
      select: () => ({
        gte: (_column: string, since: string) => {
          query.since = since;
          return { order: () => ({ limit: async () => ({ data: EVENTS, error: null }) }) };
        },
      }),
    };
  },
};

describe("refreshLearned", () => {
  let written: unknown;
  beforeEach(() => {
    written = undefined;
    writeDoc.mockReset().mockImplementation(async (_db, _user, doc: string, build: (c: unknown) => unknown) => {
      expect(doc).toBe("learned");
      const next = build(null);
      if (typeof next === "string") return next;
      written = next;
      return "ok";
    });
  });

  it("reads the person's last 30 days of events and writes what it learned, stamped with their date", async () => {
    expect(await refreshLearned(db as never, "u1", { profile_rules: PROFILE }, AT)).toBe(true);
    expect(query).toEqual({ table: "interaction_events", since: day(30) });
    expect(written).toMatchObject({ computed_on: "2026-12-13", items: [{ key: "step_minutes", status: "proposed", value: 3 }] });
  });

  it("runs at most once a day", async () => {
    const docs = { profile_rules: PROFILE, learned: { items: [], computed_on: "2026-12-13" } };
    expect(await refreshLearned(db as never, "u1", docs, AT)).toBe(false);
    expect(writeDoc).not.toHaveBeenCalled();
  });

  it("throws when the write fails, so the caller can log it", async () => {
    writeDoc.mockResolvedValue("failed");
    await expect(refreshLearned(db as never, "u1", { profile_rules: PROFILE }, AT)).rejects.toThrow("learned_write_failed");
  });
});
