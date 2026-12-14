import { beforeEach, describe, expect, it, vi } from "vitest";
import { stillOn, turnOn } from "./push";

// The browser's side of Web Push, as far as push.ts uses it: one subscription at most.
let current: ReturnType<typeof subscription> | null;
const subscribe = vi.fn();
const fetched = vi.fn();

function subscription(id: string) {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${id}`;
  return {
    endpoint,
    toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh: "BNcR", auth: "tBHI" } }),
    unsubscribe: async () => {
      current = null;
      return true;
    },
  };
}

const sent = (path: string) =>
  fetched.mock.calls.filter(([url]) => url === path).map(([, init]) => JSON.parse((init as { body: string }).body) as Record<string, unknown>);
async function turnOnNow(locale: string) {
  const result = turnOn(locale);
  await vi.runAllTimersAsync();
  return result;
}
const problems = () => sent("/api/push/problem");

beforeEach(() => {
  vi.useFakeTimers();
  current = null;
  subscribe.mockReset().mockImplementation(async () => (current = subscription("new")));
  fetched.mockReset().mockResolvedValue({ ok: true, status: 200 });
  const registration = { pushManager: { getSubscription: async () => current, subscribe } };
  vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve(registration), getRegistration: async () => registration } });
  vi.stubGlobal("Notification", { requestPermission: async () => "granted" });
  vi.stubGlobal("fetch", fetched);
  return () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  };
});

describe("turnOn", () => {
  it("saves the device in the language of the screen", async () => {
    expect(await turnOnNow("es")).toBe("on");
    expect(sent("/api/push/subscribe")).toEqual([expect.objectContaining({ locale: "es" })]);
    expect(problems()).toEqual([]);
  });

  it("tries once more when the first try fails, starting clean", async () => {
    current = subscription("stale");
    fetched.mockResolvedValueOnce({ ok: false, status: 503 });
    expect(await turnOnNow("es")).toBe("on");
    expect(sent("/api/push/subscribe").map(({ endpoint }) => endpoint)).toEqual([
      "https://fcm.googleapis.com/fcm/send/stale",
      "https://fcm.googleapis.com/fcm/send/new",
    ]);
    expect(problems()).toEqual([]);
  });

  it("after two failures says so, reports only the step and the kind, and leaves nothing on", async () => {
    subscribe.mockRejectedValue(new DOMException("Registration failed - push service error", "AbortError"));
    expect(await turnOnNow("es")).toBe("failed");
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(problems()).toEqual([{ step: "subscribe", reason: "AbortError" }]);
    fetched.mockClear().mockResolvedValue({ ok: false, status: 503 });
    subscribe.mockReset().mockImplementation(async () => (current = subscription("new")));
    expect(await turnOnNow("es")).toBe("failed");
    expect(problems()).toEqual([{ step: "save", reason: "refused" }]);
    expect(current).toBeNull();
  });

  it("doesn't wait forever for a service worker that never starts", async () => {
    vi.stubGlobal("navigator", { serviceWorker: { ready: new Promise(() => undefined), getRegistration: async () => undefined } });
    expect(await turnOnNow("es")).toBe("failed");
    expect(problems()).toEqual([{ step: "service_worker", reason: "timeout" }]);
  });
});

describe("stillOn", () => {
  it("is off without a subscription, and asks no one", async () => {
    expect(await stillOn("es")).toBe(false);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("asks for this device only, and keeps the language in use", async () => {
    current = subscription("mine");
    expect(await stillOn("es")).toBe(true);
    expect(fetched).toHaveBeenCalledWith("/api/push/subscribe", expect.objectContaining({ method: "PATCH" }));
    expect(sent("/api/push/subscribe")).toEqual([{ endpoint: "https://fcm.googleapis.com/fcm/send/mine", locale: "es" }]);
  });

  it("is off when the server doesn't have it for this person, and stands when the server can't be asked", async () => {
    current = subscription("mine");
    fetched.mockResolvedValueOnce({ ok: false, status: 404 });
    expect(await stillOn("es")).toBe(false);
    fetched.mockResolvedValueOnce({ ok: false, status: 503 });
    expect(await stillOn("es")).toBe(true);
    fetched.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await stillOn("es")).toBe(true);
  });
});
