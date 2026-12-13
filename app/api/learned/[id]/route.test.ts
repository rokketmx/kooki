import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
const writeDoc = vi.fn();
const recordEvents = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/memory/write", () => ({ writeDoc }));
vi.mock("@/lib/events", () => ({ recordEvents }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");

const STEP = "3a1f6c2e-8b4d-4e7a-9c15-2f6d8e0b4a71";
const WEIGHTS = "7c9e2d14-5f3a-4b86-a1d0-6e8f3c2b9d05";
const LEARNED = {
  items: [
    { id: STEP, key: "step_minutes", value: 3, status: "proposed", evidence: { requested: 6, first_step_only: 4 } },
    { id: WEIGHTS, key: "hint_weights", value: { restock: 0.6 }, status: "active", evidence: { shown: 9 } },
  ],
  computed_on: "2026-12-13",
};

function writesAgainst(current: Record<string, unknown> | null) {
  let written: { items: { id: string; status: string; value: unknown; evidence: object; since?: string }[] } | undefined;
  writeDoc.mockImplementation(async (_db, _user, doc: string, build: (c: unknown) => unknown) => {
    expect(doc).toBe("learned");
    const next = build(current);
    if (typeof next === "string") return next;
    written = next as typeof written;
    return "ok";
  });
  return (id: string) => written?.items.find((item) => item.id === id);
}

const answer = (id: string, body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) =>
  POST(new Request("http://localhost/x", { method: "POST", headers, body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

describe("POST /api/learned/:id", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-13T18:00:00Z"));
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db: {} });
    writeDoc.mockReset();
    recordEvents.mockReset().mockResolvedValue(1);
  });

  it("puts a proposal in use with the person's yes, and records only that they said yes", async () => {
    const item = writesAgainst(LEARNED);
    expect((await answer(STEP, { action: "accept" })).status).toBe(200);
    expect(item(STEP)).toMatchObject({ status: "active", value: 3, updated_at: "2026-12-13T18:00:00.000Z" });
    expect(recordEvents).toHaveBeenCalledWith("u1", [{ type: "learned_accepted" }]);
  });

  it("forgets a learning: no value, no evidence", async () => {
    const item = writesAgainst(LEARNED);
    expect((await answer(WEIGHTS, { action: "forget" })).status).toBe(200);
    expect(item(WEIGHTS)).toMatchObject({ status: "forgotten", value: null, evidence: {} });
    expect(recordEvents).toHaveBeenCalledWith("u1", [{ type: "learned_rejected" }]);
  });

  it("starts a learning over from now, without recording anything", async () => {
    const item = writesAgainst(LEARNED);
    expect((await answer(STEP, { action: "reset" })).status).toBe(200);
    expect(item(STEP)).toMatchObject({ status: "forgotten", value: null, since: "2026-12-13T18:00:00.000Z" });
    expect(recordEvents).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown learning, a missing document or accepting what isn't a proposal", async () => {
    writesAgainst(LEARNED);
    expect((await answer("6f1c1b7e-0000-4000-8000-000000000009", { action: "forget" })).status).toBe(404);
    expect((await answer(WEIGHTS, { action: "accept" })).status).toBe(404);
    expect((await answer("not-a-uuid", { action: "forget" })).status).toBe(404);
    writesAgainst(null);
    expect((await answer(STEP, { action: "accept" })).status).toBe(404);
    expect(recordEvents).not.toHaveBeenCalled();
  });

  it("answers 409 on a clash and 503 when the write fails", async () => {
    writeDoc.mockResolvedValue("conflict");
    expect((await answer(STEP, { action: "accept" })).status).toBe(409);
    writeDoc.mockRejectedValue(new Error("down"));
    expect((await answer(STEP, { action: "accept" })).status).toBe(503);
    expect(recordEvents).not.toHaveBeenCalled();
  });

  it("refuses other actions, extra fields, other sites and signed-out callers", async () => {
    expect((await answer(STEP, { action: "set", value: 1 })).status).toBe(400);
    expect((await answer(STEP, { action: "accept", value: 1 })).status).toBe(400);
    expect((await answer(STEP, { action: "accept" }, { "content-type": "text/plain" })).status).toBe(403);
    expect((await answer(STEP, { action: "accept" }, { "content-type": "application/json", "sec-fetch-site": "cross-site" })).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await answer(STEP, { action: "accept" })).status).toBe(401);
    expect(writeDoc).not.toHaveBeenCalled();
  });
});
