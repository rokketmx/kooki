import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
const recordEvents = vi.fn();
const refreshLearned = vi.fn();
const loadConsentedDocs = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/events", async (original) => ({ ...(await original<typeof import("@/lib/events")>()), recordEvents }));
vi.mock("@/lib/learned-store", () => ({ refreshLearned }));
vi.mock("@/lib/turn", () => ({ loadConsentedDocs }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");

// Consent and caps are checked in recordEvents' statement; the documents are read only to learn.
const db = {};
const DOCS = { profile_rules: { tz: "America/Mexico_City" } };

function post(body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) {
  return POST(new Request("http://localhost/api/events", { method: "POST", headers, body: JSON.stringify(body) }));
}

describe("POST /api/events", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db });
    recordEvents.mockReset().mockResolvedValue(1);
    loadConsentedDocs.mockReset().mockResolvedValue(DOCS);
    refreshLearned.mockReset().mockResolvedValue(true);
  });

  it("works out what it learned when kooki opens, and says so", async () => {
    expect(await (await post({ type: "app_open" })).json()).toEqual({ ok: true, learned: true });
    expect(refreshLearned).toHaveBeenCalledWith(db, "u1", DOCS, expect.any(Date));
    refreshLearned.mockResolvedValue(false);
    expect(await (await post({ type: "app_open" })).json()).toEqual({ ok: true, learned: false });
    // Not for a hint, and nothing without consent; a failure still answers 200.
    refreshLearned.mockClear();
    await post({ type: "hint_dismissed", hint: "meal_gap" });
    loadConsentedDocs.mockResolvedValue(null);
    expect(await (await post({ type: "app_open" })).json()).toEqual({ ok: true, learned: false });
    expect(refreshLearned).not.toHaveBeenCalled();
    loadConsentedDocs.mockRejectedValue(new Error("down"));
    const failed = await post({ type: "app_open" });
    expect(failed.status).toBe(200);
    expect(await failed.json()).toEqual({ ok: true, learned: false });
  });

  it("records opening kooki and a hint taken up or turned down, by kind only", async () => {
    expect((await post({ type: "app_open" })).status).toBe(200);
    expect((await post({ type: "hint_dismissed", hint: "meal_gap" })).status).toBe(200);
    expect((await post({ type: "hint_accepted", hint: "restock" })).status).toBe(200);
    expect(recordEvents.mock.calls).toEqual([
      ["u1", [{ type: "app_open" }]],
      ["u1", [{ type: "hint_dismissed", hint: "meal_gap" }]],
      ["u1", [{ type: "hint_accepted", hint: "restock" }]],
    ]);
  });

  it("answers 200 even when the event wasn't kept (no consent, cap or database), and then learns nothing", async () => {
    recordEvents.mockResolvedValue(0);
    const response = await post({ type: "app_open" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(loadConsentedDocs).not.toHaveBeenCalled();
  });

  it("refuses events only the server records, unknown hints and anything extra", async () => {
    for (const body of [
      { type: "capture" },
      { type: "meal_logged" },
      { type: "hint_shown", hint: "meal_gap" },
      { type: "hint_dismissed" },
      { type: "hint_dismissed", hint: "anything" },
      { type: "app_open", text: "hola" },
    ]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(recordEvents).not.toHaveBeenCalled();
  });

  it("refuses cross-site, without JSON and without a session", async () => {
    expect((await post({ type: "app_open" }, { "content-type": "text/plain" })).status).toBe(403);
    expect((await post({ type: "app_open" }, { "content-type": "application/json", "sec-fetch-site": "cross-site" })).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await post({ type: "app_open" })).status).toBe(401);
    expect(recordEvents).not.toHaveBeenCalled();
  });
});
