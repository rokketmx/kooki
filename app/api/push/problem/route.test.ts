import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
const warn = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn, info: vi.fn() } }));

const { POST } = await import("./route");

const call = (body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) =>
  POST(new Request("http://localhost/api/push/problem", { method: "POST", headers, body: JSON.stringify(body) }));

describe("POST /api/push/problem", () => {
  beforeEach(() => {
    warn.mockReset();
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db: {} });
  });

  it("logs the step and the kind of error, and nothing about who it was", async () => {
    expect((await call({ step: "subscribe", reason: "AbortError" })).status).toBe(200);
    expect(warn.mock.calls).toEqual([["push.device_problem", { step: "subscribe", reason: "AbortError" }]]);
  });

  it("takes only words from the list, from a signed-in person on this site", async () => {
    expect((await call({ step: "subscribe", reason: "what I had for lunch" })).status).toBe(400);
    expect((await call({ step: "subscribe", reason: "other", text: "x" })).status).toBe(400);
    expect((await call({ step: "save", reason: "other" }, { "content-type": "text/plain" })).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await call({ step: "save", reason: "refused" })).status).toBe(401);
    expect(warn).not.toHaveBeenCalled();
  });
});
