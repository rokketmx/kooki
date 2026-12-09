import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp } from "./client-ip";
import { signInErrorKey, signUpErrorKey } from "./error-key";
import { hashIp } from "./signup-limit";
import { verifyTurnstile } from "./turnstile";

vi.mock("@/lib/log", () => ({ log: { warn: vi.fn(), error: vi.fn() } }));

describe("clientIp", () => {
  it("takes the last X-Forwarded-For entry, which the edge appended", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" }))).toBe("2.2.2.2");
  });
  it("falls back to x-real-ip, then to a constant", () => {
    expect(clientIp(new Headers({ "x-real-ip": "3.3.3.3" }))).toBe("3.3.3.3");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("hashIp", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("never returns the IP and depends on the server secret", () => {
    vi.stubEnv("RATE_LIMIT_SECRET", "secret-one");
    const first = hashIp("203.0.113.7");
    expect(first).not.toContain("203.0.113.7");
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    vi.stubEnv("RATE_LIMIT_SECRET", "secret-two");
    expect(hashIp("203.0.113.7")).not.toBe(first);
  });

  it("refuses to run without the secret", () => {
    vi.stubEnv("RATE_LIMIT_SECRET", "");
    expect(() => hashIp("203.0.113.7")).toThrow("RATE_LIMIT_SECRET");
  });
});

describe("verifyTurnstile", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function stubSiteverify(response: Response | Error) {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");
    const fetchMock = vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("accepts a token Cloudflare accepts", async () => {
    const fetchMock = stubSiteverify(Response.json({ success: true }));
    expect(await verifyTurnstile("token")).toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each([
    ["Cloudflare rejects it", Response.json({ success: false })],
    ["Cloudflare answers an error status", new Response("", { status: 500 })],
    ["the answer isn't the expected shape", Response.json({ ok: true })],
    ["the network fails", new Error("offline")],
  ])("rejects when %s", async (_case, response) => {
    stubSiteverify(response);
    expect(await verifyTurnstile("token")).toBe(false);
  });
});

describe("error keys", () => {
  it("maps sign-up codes and defaults to 'unavailable'", () => {
    expect(signUpErrorKey("verification_failed")).toBe("verificationFailed");
    expect(signUpErrorKey("too_many_attempts")).toBe("tooManyAttempts");
    expect(signUpErrorKey("something_new")).toBe("unavailable");
    expect(signUpErrorKey(undefined)).toBe("unavailable");
  });

  it("maps sign-in errors without revealing a block", () => {
    expect(signInErrorKey({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 })).toBe("wrongCredentials");
    expect(signInErrorKey({ code: "BANNED_USER", status: 403 })).toBe("accountUnavailable");
    expect(signInErrorKey({ code: "over_request_rate_limit", status: 429 })).toBe("slowDown");
    expect(signInErrorKey({ status: 0 })).toBe("unavailable");
  });
});
