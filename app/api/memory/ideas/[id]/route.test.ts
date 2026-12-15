import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRIVACY_VERSION } from "@/lib/memory/profile";

const signedInUser = vi.fn();
const writeDoc = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/memory/write", () => ({ writeDoc }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const PROFILE = {
  display_name: null, focus: [], day_start_hour: 8, overwhelm: null, nutrition_mode: "meals", kcal_goal: null,
  meal_gap_hours: 5, followup_hours: 36, locale: "es", tz: "America/Mexico_City", push_enabled: false, push_hour: 8, low_energy: false,
};
const CONSENT = { adult_confirmed_at: "2026-12-01T00:00:00Z", sensitive_consent_at: "2026-12-01T00:00:00Z", privacy_version: PRIVACY_VERSION };
const IDEAS = {
  ideas: [
    { id: ID(1), text: "App de recetas", created_at: "2026-12-01T15:00:00.000Z", review_on: "2026-12-05" },
    { id: ID(2), text: "Vender kits", created_at: "2026-12-02T15:00:00.000Z", review_on: "2026-12-05" },
  ],
};

let consent: unknown;
let rows: { doc: string; content: unknown }[];
let archive: { id: string; doc: string; place: string; item: { id: string } }[];
const db = {
  from: (table: string) => ({
    select: () =>
      table === "consents"
        ? { maybeSingle: async () => ({ data: consent, error: null }) }
        : { in: async (_column: string, docs: string[]) => ({ data: rows.filter((row) => docs.includes(row.doc)), error: null }) },
    insert: (items: { doc: string; place: string; item: { id: string } }[]) => ({
      select: async () => {
        const added = items.map((item, n) => ({ id: `a${archive.length + n}`, ...item }));
        archive.push(...added);
        return { data: added, error: null };
      },
    }),
    delete: () => ({
      in: async (_column: string, ids: string[]) => {
        archive = archive.filter((row) => !ids.includes(row.id));
        return { error: null };
      },
    }),
  }),
};

function review(id: string, body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) {
  return POST(new Request(`http://localhost/api/memory/ideas/${id}`, { method: "POST", headers, body: JSON.stringify(body) }), {
    params: Promise.resolve({ id }),
  });
}
const ideas = () => (rows[1].content as typeof IDEAS).ideas;

describe("POST /api/memory/ideas/[id]", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Tuesday 15 Dec, 9:00 in Mexico City.
    vi.setSystemTime(new Date("2026-12-15T15:00:00Z"));
    consent = CONSENT;
    rows = [
      { doc: "profile_rules", content: PROFILE },
      { doc: "parking_lot", content: structuredClone(IDEAS) },
    ];
    archive = [];
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db });
    writeDoc.mockReset().mockImplementation(async (_db, _user, doc: string, build: (c: unknown) => unknown) => {
      const row = rows.find((r) => r.doc === doc)!;
      const out = build(row.content);
      if (typeof out === "string") return out;
      row.content = out;
      return "ok";
    });
  });

  it.each(["start", "later"])("%s keeps the idea and brings it back on Saturday", async (action) => {
    expect((await review(ID(1), { action })).status).toBe(200);
    expect(ideas()).toEqual([{ ...IDEAS.ideas[0], review_on: "2026-12-19" }, IDEAS.ideas[1]]);
    expect(archive).toEqual([]);
  });

  it("archive files it in Archived, with a copy to restore it", async () => {
    expect((await review(ID(2), { action: "archive" })).status).toBe(200);
    expect(ideas().map((i) => i.id)).toEqual([ID(1)]);
    expect(archive).toEqual([{ id: "a0", doc: "parking_lot", place: "ideas", item: IDEAS.ideas[1] }]);
  });

  it("answers 404, and keeps no copy, when another tab took the idea away meanwhile", async () => {
    writeDoc.mockImplementationOnce(async (_db, _user, _doc: string, build: (c: unknown) => unknown) => {
      rows[1].content = { ideas: [IDEAS.ideas[0]] };
      return build(rows[1].content);
    });
    expect((await review(ID(2), { action: "archive" })).status).toBe(404);
    expect(archive).toEqual([]);
  });

  it("answers 404 for an idea that isn't there or an id that isn't one, and writes nothing", async () => {
    expect((await review(ID(9), { action: "later" })).status).toBe(404);
    expect((await review("../profile_rules", { action: "later" })).status).toBe(404);
    expect(writeDoc).not.toHaveBeenCalled();
  });

  it("refuses another action, extra fields, another site and someone signed out", async () => {
    expect((await review(ID(1), { action: "delete" })).status).toBe(400);
    expect((await review(ID(1), { action: "later", review_on: "2030-01-01" })).status).toBe(400);
    expect((await review(ID(1), { action: "later" }, { "content-type": "application/json", "sec-fetch-site": "cross-site" })).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await review(ID(1), { action: "later" })).status).toBe(401);
    expect(writeDoc).not.toHaveBeenCalled();
  });

  it("asks for consent first", async () => {
    consent = null;
    expect((await review(ID(1), { action: "later" })).status).toBe(403);
  });
});
