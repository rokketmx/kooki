import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const purgeExpired = vi.fn();
vi.mock("@/lib/purge", () => ({ purgeExpired }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");

const TOKEN = "test-cron-token-not-a-secret";
const PURGED = { events: 12, quota: 3, usage: 2, demo_sessions: 1, signup_attempts: 0, photos: 4 };

const call = (authorization?: string) =>
  POST(new Request("http://localhost/api/cron/daily", { method: "POST", headers: authorization ? { authorization } : {} }));

describe("POST /api/cron/daily", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_TOKEN", TOKEN);
    purgeExpired.mockReset().mockResolvedValue(PURGED);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("purges with the right token and answers counts only", async () => {
    const response = await call(`Bearer ${TOKEN}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, purged: PURGED });
  });

  it("refuses a wrong, missing or differently shaped token without purging", async () => {
    for (const header of [undefined, "Bearer nope", `Bearer ${TOKEN}x`, TOKEN, `Basic ${TOKEN}`]) {
      expect((await call(header)).status).toBe(401);
    }
    expect(purgeExpired).not.toHaveBeenCalled();
  });

  it("doesn't exist while CRON_TOKEN isn't set", async () => {
    vi.stubEnv("CRON_TOKEN", "");
    expect((await call("Bearer ")).status).toBe(404);
    expect(purgeExpired).not.toHaveBeenCalled();
  });

  it("answers 503 when the purge fails", async () => {
    purgeExpired.mockRejectedValue(new Error("down"));
    expect((await call(`Bearer ${TOKEN}`)).status).toBe(503);
  });
});
