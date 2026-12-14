import { describe, expect, it } from "vitest";
import { knownPushService, subscriptionInput } from "./subscription";

// Made-up keys in the browser's base64url shape; nothing real.
const KEYS = { p256dh: `B${"x".repeat(86)}`, auth: "a".repeat(22) };

describe("knownPushService", () => {
  it("accepts the push services browsers use", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ]) {
      expect(knownPushService(endpoint), endpoint).toBe(true);
    }
  });

  it("refuses anything the daily job shouldn't call", () => {
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com:8443/x",
      "https://user:pw@fcm.googleapis.com/x",
      "https://fcm.googleapis.com.evil.example/x",
      "https://evilpush.apple.com.example/x",
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/x",
      "not a url",
    ]) {
      expect(knownPushService(endpoint), endpoint).toBe(false);
    }
  });
});

describe("subscriptionInput", () => {
  it("takes what PushSubscription.toJSON() gives, with the screen's language", () => {
    const input = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: KEYS, locale: "es" };
    expect(subscriptionInput.parse(input)).toEqual(input);
  });

  it("refuses other fields, odd keys or another language", () => {
    const base = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: KEYS, locale: "es" };
    expect(subscriptionInput.safeParse({ ...base, user_id: "x" }).success).toBe(false);
    expect(subscriptionInput.safeParse({ ...base, keys: { ...KEYS, auth: "a b" } }).success).toBe(false);
    expect(subscriptionInput.safeParse({ ...base, locale: "fr" }).success).toBe(false);
  });
});
