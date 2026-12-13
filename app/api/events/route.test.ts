import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
const recordEvents = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/events", async (original) => ({ ...(await original<typeof import("@/lib/events")>()), recordEvents }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");

// The route reads nothing through the Data API: consent and caps are checked in recordEvents' statement.
const db = { from: () => { throw new Error("no Data API reads"); } };

function post(body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) {
  return POST(new Request("http://localhost/api/events", { method: "POST", headers, body: JSON.stringify(body) }));
}

describe("POST /api/events", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db });
    recordEvents.mockReset().mockResolvedValue(1);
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

  it("answers 200 even when the event wasn't kept (no consent, cap or database)", async () => {
    recordEvents.mockResolvedValue(0);
    expect((await post({ type: "app_open" })).status).toBe(200);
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
