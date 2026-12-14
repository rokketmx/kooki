import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendDaily = vi.fn();
vi.mock("@/lib/push/daily", () => ({ sendDaily }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");

const TOKEN = "test-cron-token-not-a-secret";
const call = (authorization?: string) =>
  POST(new Request("http://localhost/api/push/daily", { method: "POST", headers: authorization ? { authorization } : {} }));

describe("POST /api/push/daily", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_TOKEN", TOKEN);
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "test-public");
    vi.stubEnv("VAPID_PRIVATE_KEY", "test-private-not-a-secret");
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@kooki.invalid");
    sendDaily.mockReset().mockResolvedValue({ sent: 2, gone: 1, failed: 0 });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("sends with the right token and answers counts only", async () => {
    const response = await call(`Bearer ${TOKEN}`);
    expect(await response.json()).toEqual({ ok: true, sent: 2, gone: 1, failed: 0 });
    expect(sendDaily).toHaveBeenCalledWith({ publicKey: "test-public", privateKey: "test-private-not-a-secret", subject: "mailto:test@kooki.invalid" });
  });

  it("refuses a wrong token, and doesn't exist without CRON_TOKEN", async () => {
    expect((await call("Bearer nope")).status).toBe(401);
    vi.stubEnv("CRON_TOKEN", "");
    expect((await call(`Bearer ${TOKEN}`)).status).toBe(404);
    expect(sendDaily).not.toHaveBeenCalled();
  });

  it("sends nothing while the VAPID keys aren't set", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    expect(await (await call(`Bearer ${TOKEN}`)).json()).toEqual({ ok: true, configured: false });
    expect(sendDaily).not.toHaveBeenCalled();
  });

  it("answers 503 when sending fails", async () => {
    sendDaily.mockRejectedValue(new Error("down"));
    expect((await call(`Bearer ${TOKEN}`)).status).toBe(503);
  });
});
