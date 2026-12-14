import { beforeEach, describe, expect, it, vi } from "vitest";

const signedInUser = vi.fn();
const loadConsentedDocs = vi.fn();
const saveSubscription = vi.fn();
const deleteSubscription = vi.fn();
vi.mock("@/lib/auth/server", () => ({ signedInUser }));
vi.mock("@/lib/turn", () => ({ loadConsentedDocs }));
vi.mock("@/lib/push/store", () => ({ saveSubscription, deleteSubscription }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { POST, DELETE } = await import("./route");

const JSON_HEADERS = { "content-type": "application/json" };
const SUB = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "BNcR", auth: "tBHI" }, locale: "es" };

const call = (handler: typeof POST, body: unknown, headers: Record<string, string> = JSON_HEADERS) =>
  handler(new Request("http://localhost/api/push/subscribe", { method: "POST", headers, body: JSON.stringify(body) }));

describe("/api/push/subscribe", () => {
  beforeEach(() => {
    signedInUser.mockReset().mockResolvedValue({ userId: "u1", db: {} });
    loadConsentedDocs.mockReset().mockResolvedValue({ profile_rules: {} });
    saveSubscription.mockReset().mockResolvedValue(undefined);
    deleteSubscription.mockReset().mockResolvedValue(undefined);
  });

  it("saves this device for the signed-in person", async () => {
    expect((await call(POST, SUB)).status).toBe(200);
    expect(saveSubscription).toHaveBeenCalledWith("u1", SUB);
  });

  it("refuses an endpoint outside the push services, and anything but same-origin JSON", async () => {
    expect((await call(POST, { ...SUB, endpoint: "https://169.254.169.254/x" })).status).toBe(400);
    expect((await call(POST, SUB, { "content-type": "text/plain" })).status).toBe(403);
    expect((await call(POST, SUB, { ...JSON_HEADERS, "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(saveSubscription).not.toHaveBeenCalled();
  });

  it("needs a session and both consents", async () => {
    loadConsentedDocs.mockResolvedValue(null);
    expect((await call(POST, SUB)).status).toBe(403);
    signedInUser.mockResolvedValue(null);
    expect((await call(POST, SUB)).status).toBe(401);
    expect(saveSubscription).not.toHaveBeenCalled();
  });

  it("removes only the person's own device", async () => {
    expect((await call(DELETE, { endpoint: SUB.endpoint })).status).toBe(200);
    expect(deleteSubscription).toHaveBeenCalledWith("u1", SUB.endpoint);
  });

  it("answers 503 when the database can't be reached", async () => {
    saveSubscription.mockRejectedValue(new Error("down"));
    expect((await call(POST, SUB)).status).toBe(503);
  });
});
