import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demoCookie, readSession, signSession } from "./session";

const ID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

describe("demo session cookie", () => {
  beforeEach(() => vi.stubEnv("DEMO_SESSION_SECRET", "secret-one"));
  afterEach(() => vi.unstubAllEnvs());

  it("reads back the id it signed", () => {
    expect(readSession(signSession(ID))).toBe(ID);
  });

  it("refuses a forged, altered or malformed value", () => {
    const signed = signSession(ID);
    const other = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4c";
    expect(readSession(`${other}.${signed.split(".")[1]}`)).toBeNull();
    expect(readSession(`${signed}x`)).toBeNull();
    expect(readSession(`${signed}.extra`)).toBeNull();
    expect(readSession(ID)).toBeNull();
    expect(readSession("not-a-uuid.abc")).toBeNull();
    expect(readSession("")).toBeNull();
    expect(readSession(undefined)).toBeNull();
    expect(readSession(`${signed}${"a".repeat(200)}`)).toBeNull();
  });

  it("refuses a cookie signed with another secret", () => {
    const signed = signSession(ID);
    vi.stubEnv("DEMO_SESSION_SECRET", "secret-two");
    expect(readSession(signed)).toBeNull();
  });

  it("throws without the secret, naming only the variable", () => {
    vi.stubEnv("DEMO_SESSION_SECRET", "");
    expect(() => signSession(ID)).toThrow("DEMO_SESSION_SECRET");
  });

  it("finds its cookie among others", () => {
    const request = (cookie?: string) =>
      new Request("http://localhost/api/demo/turn", cookie ? { headers: { cookie } } : undefined);
    expect(demoCookie(request("a=1; kooki_demo=x.y=; b=2"))).toBe("x.y=");
    expect(demoCookie(request("kooki_demo_other=1"))).toBeUndefined();
    expect(demoCookie(request())).toBeUndefined();
  });
});
