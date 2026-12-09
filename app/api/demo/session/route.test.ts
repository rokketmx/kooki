import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const openSession = vi.fn();
vi.mock("@/lib/demo/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/demo/session")>()),
  openSession,
}));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");
const { signSession } = await import("@/lib/demo/session");

const ID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

function start(headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost/api/demo/session", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: "{}",
    }),
  );
}

describe("POST /api/demo/session", () => {
  beforeEach(() => {
    vi.stubEnv("DEMO_SESSION_SECRET", "secret-one");
    openSession.mockReset().mockResolvedValue(ID);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("opens a session and sets a signed, http-only, same-site cookie for the demo's routes only", async () => {
    const res = await start({ "x-forwarded-for": "203.0.113.7" });
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`kooki_demo=${signSession(ID)}`);
    for (const flag of ["Path=/api/demo", "Max-Age=86400", "HttpOnly", "Secure", "SameSite=Strict"]) expect(cookie).toContain(flag);
    expect(openSession).toHaveBeenCalledOnce();
  });

  it("keeps a session that is still valid", async () => {
    const res = await start({ cookie: `kooki_demo=${signSession(ID)}` });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(openSession).not.toHaveBeenCalled();
  });

  it("opens a new one when the cookie is forged", async () => {
    await start({ cookie: `kooki_demo=${ID}.forged` });
    expect(openSession).toHaveBeenCalledOnce();
  });

  it("answers 429 past the sessions per IP and 503 when the backend can't count", async () => {
    openSession.mockResolvedValueOnce(null);
    expect((await start()).status).toBe(429);
    openSession.mockRejectedValueOnce(new Error("paused"));
    expect((await start()).status).toBe(503);
  });

  it("refuses cross-site requests", async () => {
    expect((await start({ "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(openSession).not.toHaveBeenCalled();
  });
});
