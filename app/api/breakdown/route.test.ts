import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRIVACY_VERSION } from "@/lib/memory/profile";

const signedInUser = vi.fn();
const takeTurn = vi.fn();
const takeGlobalTurn = vi.fn();
const runBreakdown = vi.fn();
const recordEvents = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/quota", () => ({ takeTurn, takeGlobalTurn }));
vi.mock("@/lib/ai/bedrock", () => ({ runBreakdown }));
vi.mock("@/lib/events", () => ({ recordEvents }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");

const PROFILE = {
  display_name: null, focus: [], day_start_hour: 8, overwhelm: null, nutrition_mode: "meals", kcal_goal: null,
  meal_gap_hours: 5, followup_hours: 36, locale: "es", tz: "America/Mexico_City", push_enabled: false, push_hour: 8, low_energy: false,
};
const CONSENT = { adult_confirmed_at: "2026-12-01T00:00:00Z", sensitive_consent_at: "2026-12-01T00:00:00Z", privacy_version: PRIVACY_VERSION };
// A meeting at 12:30 in Mexico City: at 12:05 there are 25 free minutes.
const CALENDAR = {
  events: [{ id: "00000000-0000-4000-8000-000000000002", title: "Junta", kind: "meeting", date: "2026-12-09", start: "12:30", source: "text" }],
  recurring: [],
};
const STEPS = [
  { title: "Abrir la puerta de la bodega", minutes: 3 },
  { title: "Sacar las cajas del piso", minutes: 15 },
  { title: "Tirar lo que esté roto", minutes: 15 },
];

let consent: unknown;
let rows: { doc: string; content: unknown }[];
let asked: string[];
const db = {
  from: (table: string) => ({
    select: () =>
      table === "consents"
        ? { maybeSingle: async () => ({ data: consent, error: null }) }
        : {
            in: async (_column: string, docs: string[]) => {
              asked = docs;
              return { data: rows.filter((row) => docs.includes(row.doc)), error: null };
            },
          },
  }),
};

function breakdown(body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) {
  return POST(new Request("http://localhost/api/breakdown", { method: "POST", headers, body: JSON.stringify(body) }));
}

describe("POST /api/breakdown", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T18:05:00Z"));
    consent = CONSENT;
    rows = [
      { doc: "profile_rules", content: PROFILE },
      { doc: "calendar_context", content: CALENDAR },
    ];
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db });
    takeTurn.mockReset().mockResolvedValue(true);
    takeGlobalTurn.mockReset().mockResolvedValue(true);
    runBreakdown.mockReset().mockResolvedValue({ ok: true, output: { steps: STEPS } });
    recordEvents.mockReset().mockResolvedValue(1);
  });

  it("answers 3 steps fitted to the free time before the next event", async () => {
    const response = await breakdown({ title: "Arreglar la bodega" });
    expect(response.status).toBe(200);
    const body = await response.json();
    // Only what the steps need; the rest of the memory isn't read.
    expect(asked).toEqual(["profile_rules", "calendar_context", "learned"]);
    expect(body.free_minutes).toBe(25);
    expect(body.fits).toBe(true);
    expect(body.steps.map((s: { minutes: number }) => s.minutes)).toEqual([3, 5, 5]);
    const message = runBreakdown.mock.calls[0][0] as string;
    expect(message).toContain('"free_minutes":25');
    expect(message).toContain("Arreglar la bodega");
    expect(recordEvents).toHaveBeenCalledWith("u1", [{ type: "breakdown_requested" }]);
  });

  it("makes the steps shorter once the person said yes to it (learned step_minutes)", async () => {
    const learned = (status: string) => ({
      doc: "learned",
      content: { items: [{ id: "3a1f6c2e-8b4d-4e7a-9c15-2f6d8e0b4a71", key: "step_minutes", value: 3, status, evidence: {} }] },
    });
    rows.push(learned("proposed"));
    expect((await (await breakdown({ title: "x" })).json()).steps.map((s: { minutes: number }) => s.minutes)).toEqual([3, 5, 5]);
    rows[2] = learned("active");
    expect((await (await breakdown({ title: "x" })).json()).steps.map((s: { minutes: number }) => s.minutes)).toEqual([3, 3, 3]);
    expect(runBreakdown.mock.calls[1][0]).toContain('"step_minutes":3');
  });

  it("spends a turn of the account's and the global cap", async () => {
    takeTurn.mockResolvedValue(false);
    expect((await breakdown({ title: "x" })).status).toBe(429);
    takeTurn.mockResolvedValue(true);
    takeGlobalTurn.mockResolvedValue(false);
    expect((await breakdown({ title: "x" })).status).toBe(429);
    expect(runBreakdown).not.toHaveBeenCalled();
  });

  it("refuses bad input, other sites and missing consent before calling the model", async () => {
    expect((await breakdown({ title: "" })).status).toBe(400);
    expect((await breakdown({ title: "x".repeat(121) })).status).toBe(400);
    expect((await breakdown({ title: "x", extra: 1 })).status).toBe(400);
    expect((await breakdown({ title: "x" }, { "content-type": "text/plain" })).status).toBe(403);
    expect((await breakdown({ title: "x" }, { "content-type": "application/json", "sec-fetch-site": "cross-site" })).status).toBe(403);
    consent = null;
    expect(await (await breakdown({ title: "x" })).json()).toEqual({ error: "consent_required" });
    signedInUser.mockResolvedValue(null);
    expect((await breakdown({ title: "x" })).status).toBe(401);
    expect(runBreakdown).not.toHaveBeenCalled();
    expect(takeTurn).not.toHaveBeenCalled();
  });

  it("answers 503 and records nothing when the model fails", async () => {
    runBreakdown.mockResolvedValue({ ok: false, reason: "unavailable" });
    expect((await breakdown({ title: "x" })).status).toBe(503);
    expect(recordEvents).not.toHaveBeenCalled();
  });
});
