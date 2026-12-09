import { beforeEach, describe, expect, it, vi } from "vitest";

const verifyTurnstile = vi.fn<(token: string) => Promise<boolean>>();
const takeSignupSlot = vi.fn<(ip: string) => Promise<boolean>>();
const createUser = vi.fn();
vi.mock("@/lib/auth/turnstile", () => ({ verifyTurnstile }));
vi.mock("@/lib/auth/signup-limit", () => ({ takeSignupSlot }));
vi.mock("@/lib/auth/admin", () => ({ authAdmin: () => ({ createUser }) }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), info: vi.fn() } }));

const { POST } = await import("./route");

const VALID = { email: "lucia@kooki.invalid", password: "a-long-password", turnstileToken: "token" };

function signUp(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost/api/auth/sign-up", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/auth/sign-up", () => {
  beforeEach(() => {
    verifyTurnstile.mockReset().mockResolvedValue(true);
    takeSignupSlot.mockReset().mockResolvedValue(true);
    createUser.mockReset().mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  });

  it("creates the account and answers 201", async () => {
    const res = await signUp(VALID);
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(createUser).toHaveBeenCalledWith(expect.objectContaining({ email: VALID.email, password: VALID.password }));
  });

  it.each([
    ["no body", "not json"],
    ["a bad email", { ...VALID, email: "nope" }],
    ["a short password", { ...VALID, password: "short" }],
    ["no Turnstile token", { email: VALID.email, password: VALID.password }],
    ["an oversized password", { ...VALID, password: "x".repeat(129) }],
  ])("answers 400 for %s, before any check", async (_case, body) => {
    const res = await signUp(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_input" });
    expect(verifyTurnstile).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  it("answers 403 to a bot that fails Turnstile and creates nothing", async () => {
    verifyTurnstile.mockResolvedValue(false);
    const res = await signUp(VALID);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "verification_failed" });
    expect(takeSignupSlot).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  it("answers 429 past the per-IP cap, counting the address the first proxy saw", async () => {
    takeSignupSlot.mockResolvedValue(false);
    const res = await signUp(VALID, { "x-forwarded-for": "6.6.6.6, 203.0.113.7, 10.0.0.1, 10.0.0.2, 10.0.0.3" });
    expect(res.status).toBe(429);
    expect(takeSignupSlot).toHaveBeenCalledWith("203.0.113.7");
    expect(createUser).not.toHaveBeenCalled();
  });

  it("answers 201 for an address that already has an account, so it can't be probed", async () => {
    createUser.mockResolvedValue({ data: { user: null }, error: { status: 422, code: "USER_ALREADY_EXISTS" } });
    const res = await signUp(VALID);
    expect(res.status).toBe(201);
  });

  it("answers 503 without internals when the backend fails", async () => {
    createUser.mockResolvedValue({ data: { user: null }, error: { status: 500, code: "INTERNAL" } });
    const res = await signUp(VALID);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "unavailable" });
  });

  it("answers 503 when the rate-limit table can't be reached", async () => {
    takeSignupSlot.mockRejectedValue(new Error("connect ECONNREFUSED"));
    const res = await signUp(VALID);
    expect(res.status).toBe(503);
    expect(createUser).not.toHaveBeenCalled();
  });
});
