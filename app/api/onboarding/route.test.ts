import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRIVACY_VERSION } from "@/lib/memory/profile";

const signedInUser = vi.fn();
const writeDoc = vi.fn();
const recordConsent = vi.fn();
const renewConsent = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/consent/record", () => ({ recordConsent, renewConsent }));
vi.mock("@/lib/memory/write", () => ({ writeDoc }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), info: vi.fn() } }));

const { PATCH, POST } = await import("./route");

const VALID = {
  display_name: "Lucía",
  adult_confirmed: true,
  focus: ["kids_school"],
  day_start_hour: 7,
  overwhelm: "forgetting",
  sensitive_consent: true,
  privacy_version: PRIVACY_VERSION,
  tz: "America/Mexico_City",
  locale: "es",
};

function onboard(body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) {
  return POST(
    new Request("http://localhost/api/onboarding", {
      method: "POST",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/onboarding", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db: {} });
    writeDoc.mockReset().mockResolvedValue("ok");
    recordConsent.mockReset().mockResolvedValue(undefined);
  });

  it("saves profile_rules as the signed-in user and answers 200", async () => {
    const res = await onboard(VALID);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(writeDoc).toHaveBeenCalledWith({}, "u1", "profile_rules", expect.any(Function));
    const build = writeDoc.mock.calls[0][3] as (current: null) => Record<string, unknown>;
    expect(build(null)).toMatchObject({ display_name: "Lucía" });
    expect(recordConsent).toHaveBeenCalledWith("u1");
  });

  it("records consent only after the profile is saved", async () => {
    writeDoc.mockResolvedValue("failed");
    await onboard(VALID);
    expect(recordConsent).not.toHaveBeenCalled();
  });

  it("answers 401 without a session and writes nothing", async () => {
    signedInUser.mockResolvedValue(null);
    const res = await onboard(VALID);
    expect(res.status).toBe(401);
    expect(writeDoc).not.toHaveBeenCalled();
  });

  it.each([
    ["no body", "not json"],
    ["no 18+ confirmation (B2)", { ...VALID, adult_confirmed: false }],
    ["no consent (B6)", { ...VALID, sensitive_consent: undefined }],
  ])("answers 400 for %s and writes nothing", async (_case, body) => {
    const res = await onboard(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_input" });
    expect(writeDoc).not.toHaveBeenCalled();
    expect(recordConsent).not.toHaveBeenCalled();
  });

  it("answers 400 to an oversized body", async () => {
    const res = await onboard({ ...VALID, padding: "x".repeat(3_000) });
    expect(res.status).toBe(400);
    expect(writeDoc).not.toHaveBeenCalled();
  });

  it.each([
    ["a cross-site fetch", { "content-type": "application/json", "sec-fetch-site": "cross-site" }],
    ["a same-site fetch from another subdomain", { "content-type": "application/json", "sec-fetch-site": "same-site" }],
    ["a form post (text/plain)", { "content-type": "text/plain" }],
  ])("answers 403 to %s before reading the session", async (_case, headers) => {
    const res = await onboard(VALID, headers);
    expect(res.status).toBe(403);
    expect(signedInUser).not.toHaveBeenCalled();
    expect(writeDoc).not.toHaveBeenCalled();
  });

  it("accepts a same-origin fetch", async () => {
    const res = await onboard(VALID, { "content-type": "application/json", "sec-fetch-site": "same-origin" });
    expect(res.status).toBe(200);
  });

  it("answers 409 and saves nothing when the page showed an older notice", async () => {
    const res = await onboard({ ...VALID, privacy_version: "older" });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "notice_changed" });
    expect(writeDoc).not.toHaveBeenCalled();
    expect(recordConsent).not.toHaveBeenCalled();
  });

  it("answers 409 when the document keeps changing underneath", async () => {
    writeDoc.mockResolvedValue("conflict");
    expect((await onboard(VALID)).status).toBe(409);
  });

  it.each([
    ["the write fails", () => writeDoc.mockResolvedValue("failed")],
    ["the write throws", () => writeDoc.mockRejectedValue(new Error("ECONNRESET"))],
    ["the session can't be read", () => signedInUser.mockRejectedValue(new Error("ECONNREFUSED"))],
    ["consent can't be recorded", () => recordConsent.mockRejectedValue(new Error("ECONNREFUSED"))],
  ])("answers 503 without internals when %s", async (_case, arrange) => {
    arrange();
    const res = await onboard(VALID);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "unavailable" });
  });
});

describe("PATCH /api/onboarding", () => {
  const renew = (body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) =>
    PATCH(new Request("http://localhost/api/onboarding", { method: "PATCH", headers, body: JSON.stringify(body) }));

  const RENEWAL = { sensitive_consent: true, privacy_version: PRIVACY_VERSION };

  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db: {} });
    writeDoc.mockReset();
    recordConsent.mockReset();
    renewConsent.mockReset().mockResolvedValue(true);
  });

  it("renews the consent of the signed-in user and leaves their answers alone", async () => {
    const res = await renew(RENEWAL);
    expect(res.status).toBe(200);
    expect(renewConsent).toHaveBeenCalledWith("u1");
    expect(writeDoc).not.toHaveBeenCalled();
    expect(recordConsent).not.toHaveBeenCalled();
  });

  it("answers 409 when there is no earlier onboarding", async () => {
    renewConsent.mockResolvedValue(false);
    const res = await renew(RENEWAL);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "onboarding_required" });
  });

  it.each([
    ["no consent", { privacy_version: PRIVACY_VERSION }],
    ["no version of the notice", { sensitive_consent: true }],
    ["a consent that isn't true", { ...RENEWAL, sensitive_consent: false }],
    ["anything else in the body", { ...RENEWAL, display_name: null }],
  ])("answers 400 for %s and records nothing", async (_case, body) => {
    expect((await renew(body)).status).toBe(400);
    expect(renewConsent).not.toHaveBeenCalled();
  });

  it("answers 409 and records nothing when the page showed an older notice", async () => {
    const res = await renew({ ...RENEWAL, privacy_version: "older" });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "notice_changed" });
    expect(renewConsent).not.toHaveBeenCalled();
  });

  it("answers 401 without a session and 403 to a cross-site request", async () => {
    signedInUser.mockResolvedValue(null);
    expect((await renew(RENEWAL)).status).toBe(401);
    const crossSite = { "content-type": "application/json", "sec-fetch-site": "cross-site" };
    expect((await renew(RENEWAL, crossSite)).status).toBe(403);
    expect(renewConsent).not.toHaveBeenCalled();
  });

  it("answers 503 without internals when the database fails", async () => {
    renewConsent.mockRejectedValue(new Error("ECONNREFUSED"));
    const res = await renew(RENEWAL);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "unavailable" });
  });
});
