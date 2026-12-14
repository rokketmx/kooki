import { beforeEach, describe, expect, it, vi } from "vitest";

const allSubscriptions = vi.fn();
const dropSubscriptions = vi.fn();
const claimDay = vi.fn();
vi.mock("./store", () => ({ allSubscriptions, claimDay, dropSubscriptions }));
vi.mock("@/lib/log", () => ({ log: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const { payloadFor, sendDaily } = await import("./daily");

const VAPID = { publicKey: "pub", privateKey: "priv", subject: "mailto:test@kooki.invalid" };
// 8:17 in Mexico City (UTC−6).
const MORNING = new Date("2026-12-14T14:17:00Z");
const sub = (n: number, locale: "en" | "es" = "es") => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, p256dh: "p", auth: "a", locale });

describe("sendDaily", () => {
  beforeEach(() => {
    allSubscriptions.mockReset();
    dropSubscriptions.mockReset().mockResolvedValue(undefined);
    claimDay.mockReset().mockResolvedValue(true);
  });

  it("sends one push per device and drops the ones the push service says are gone", async () => {
    allSubscriptions.mockResolvedValue(Array.from({ length: 23 }, (_, n) => sub(n)));
    const send = vi.fn(async (s: { endpoint: string }): Promise<"sent" | "gone" | "failed"> =>
      s.endpoint.endsWith("/3") ? "gone" : s.endpoint.endsWith("/7") ? "failed" : "sent",
    );
    expect(await sendDaily(VAPID, MORNING, send)).toEqual({ sent: 21, gone: 1, failed: 1 });
    expect(send).toHaveBeenCalledTimes(23);
    expect(dropSubscriptions).toHaveBeenCalledWith(["https://fcm.googleapis.com/fcm/send/3"]);
  });

  it("sends only in the morning of Mexico City", async () => {
    allSubscriptions.mockResolvedValue([sub(1)]);
    const send = vi.fn(async () => "sent" as const);
    const at = (utc: string) => sendDaily(VAPID, new Date(`2026-12-14T${utc}:00Z`), send);
    for (const utc of ["12:59", "17:00", "05:30"]) expect(await at(utc)).toEqual({ skipped: "not_morning" });
    expect(claimDay).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(await at("13:00")).toMatchObject({ sent: 1 });
    expect(await at("16:59")).toMatchObject({ sent: 1 });
  });

  it("sends once a day, and leaves the day free when it couldn't read the devices", async () => {
    const send = vi.fn(async () => "sent" as const);
    allSubscriptions.mockRejectedValueOnce(new Error("down"));
    await expect(sendDaily(VAPID, MORNING, send)).rejects.toThrow("down");
    expect(claimDay).not.toHaveBeenCalled();

    allSubscriptions.mockResolvedValue([sub(1)]);
    claimDay.mockResolvedValue(false);
    expect(await sendDaily(VAPID, MORNING, send)).toEqual({ skipped: "already_sent" });
    expect(claimDay).toHaveBeenCalledWith("2026-12-14");
    expect(send).not.toHaveBeenCalled();
  });

  it("writes the card in the language the person opted in with, with nothing from their memory", () => {
    expect(JSON.parse(payloadFor("es"))).toEqual({ title: "kooki", body: "Tu tarjeta de hoy está lista. Ábrela cuando puedas.", url: "/start?from=push" });
    expect(JSON.parse(payloadFor("en")).body).toBe("Your card for today is ready. Open it whenever you can.");
  });
});
