import { beforeEach, describe, expect, it, vi } from "vitest";

const allSubscriptions = vi.fn();
const dropSubscriptions = vi.fn();
vi.mock("./store", () => ({ allSubscriptions, dropSubscriptions }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { payloadFor, sendDaily } = await import("./daily");

const VAPID = { publicKey: "pub", privateKey: "priv", subject: "mailto:test@kooki.invalid" };
const sub = (n: number, locale: "en" | "es" = "es") => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, p256dh: "p", auth: "a", locale });

describe("sendDaily", () => {
  beforeEach(() => {
    allSubscriptions.mockReset();
    dropSubscriptions.mockReset().mockResolvedValue(undefined);
  });

  it("sends one push per device and drops the ones the push service says are gone", async () => {
    allSubscriptions.mockResolvedValue(Array.from({ length: 23 }, (_, n) => sub(n)));
    const send = vi.fn(async (s: { endpoint: string }): Promise<"sent" | "gone" | "failed"> =>
      s.endpoint.endsWith("/3") ? "gone" : s.endpoint.endsWith("/7") ? "failed" : "sent",
    );
    expect(await sendDaily(VAPID, send)).toEqual({ sent: 21, gone: 1, failed: 1 });
    expect(send).toHaveBeenCalledTimes(23);
    expect(dropSubscriptions).toHaveBeenCalledWith(["https://fcm.googleapis.com/fcm/send/3"]);
  });

  it("writes the card in the language the person opted in with, with nothing from their memory", () => {
    expect(JSON.parse(payloadFor("es"))).toEqual({ title: "kooki", body: "Tu tarjeta de hoy está lista. Ábrela cuando puedas.", url: "/start?from=push" });
    expect(JSON.parse(payloadFor("en")).body).toBe("Your card for today is ready. Open it whenever you can.");
  });
});
