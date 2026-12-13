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
const followup = (n: number, next_check_at: string) => ({
  id: ID(n), topic: `Cotización ${n}`, contact: null, status: "waiting_reply", created_at: "2026-12-01T15:00:00Z", next_check_at,
});
const FOLLOWUPS = { items: [followup(1, "2026-12-05T15:00:00Z"), followup(2, "2026-12-12T15:00:00Z")] };

let consent: unknown;
let rows: { doc: string; content: unknown; updated_at: string }[];
let archive: { id: string; doc: string; place: string; item: { id: string } }[];
const db = {
  from: (table: string) => ({
    select: () =>
      table === "consents"
        ? { maybeSingle: async () => ({ data: consent, error: null }) }
        : Object.assign(Promise.resolve({ data: rows, error: null }), {
            neq: async (column: "doc", value: string) => ({ data: rows.filter((row) => row[column] !== value), error: null }),
          }),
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

function restart(body: unknown = {}, headers: Record<string, string> = { "content-type": "application/json" }) {
  return POST(new Request("http://localhost/api/restart", { method: "POST", headers, body: JSON.stringify(body) }));
}

describe("POST /api/restart", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-13T15:00:00Z"));
    consent = CONSENT;
    // Nothing changed since the 9th: 4 days away.
    rows = [
      { doc: "profile_rules", content: PROFILE, updated_at: "2026-12-01T15:00:00Z" },
      { doc: "followups", content: FOLLOWUPS, updated_at: "2026-12-09T15:00:00Z" },
    ];
    archive = [];
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db });
    writeDoc.mockReset().mockImplementation(async (_db, _user, doc: string, build: (c: unknown) => unknown) => {
      const row = rows.find((r) => r.doc === doc)!;
      const out = build(row.content);
      if (typeof out === "string") return out;
      row.content = out;
      row.updated_at = new Date().toISOString();
      return "ok";
    });
  });

  it("files only the follow-ups whose check came round more than 3 days ago, and keeps a copy", async () => {
    expect(await (await restart()).json()).toEqual({ away: true, archived: 1 });
    expect((rows[1].content as typeof FOLLOWUPS).items.map((item) => item.id)).toEqual([ID(2)]);
    expect(archive).toEqual([{ id: "a0", doc: "followups", place: "items", item: FOLLOWUPS.items[0] }]);
  });

  it("does nothing the second time, or when the person was here lately", async () => {
    await restart();
    expect(await (await restart()).json()).toEqual({ away: false, archived: 0 });
    expect(archive).toHaveLength(1);
    rows[1].updated_at = "2026-12-12T15:00:00Z";
    expect(await (await restart()).json()).toEqual({ away: false, archived: 0 });
  });

  it("doesn't take a learned document worked out on opening kooki as being back", async () => {
    rows.push({ doc: "learned", content: { items: [] }, updated_at: "2026-12-13T14:59:00Z" });
    expect(await (await restart()).json()).toEqual({ away: true, archived: 1 });
  });

  it("leaves a follow-up that was marked done on another device meanwhile", async () => {
    writeDoc.mockImplementationOnce(async (_db, _user, _doc: string, build: (c: unknown) => unknown) => {
      const done = { items: FOLLOWUPS.items.map((item) => ({ ...item, status: "done" })) };
      return typeof build(done) === "string" ? "missing" : "ok";
    });
    expect(await (await restart()).json()).toEqual({ away: true, archived: 0 });
    expect(archive).toEqual([]);
  });

  it("takes the copy back when the document can't be written", async () => {
    writeDoc.mockResolvedValue("conflict");
    expect(await (await restart()).json()).toEqual({ away: true, archived: 0 });
    expect(archive).toEqual([]);
  });

  it("refuses other sites, a body, signed-out callers and missing consent", async () => {
    expect((await restart({}, { "content-type": "text/plain" })).status).toBe(403);
    expect((await restart({ archive: "all" })).status).toBe(400);
    consent = null;
    expect((await restart()).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await restart()).status).toBe(401);
    expect(writeDoc).not.toHaveBeenCalled();
  });
});
