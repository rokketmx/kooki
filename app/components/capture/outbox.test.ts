import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearOutbox, keepForLater, knownAccount, rememberAccount, sendWaiting, waitingFor } from "./outbox";

let stored: Map<string, string>;
let full: boolean;

beforeEach(() => {
  stored = new Map();
  full = false;
  const methods = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new Error("QuotaExceededError");
      stored.set(key, value);
    },
    removeItem: (key: string) => stored.delete(key),
  };
  // As in a browser: the stored keys are the object's own, the methods aren't.
  vi.stubGlobal("localStorage", new Proxy(methods, { ownKeys: () => [...stored.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
  vi.stubGlobal("navigator", {});
});

const texts = (userId: string) => waitingFor(userId).map((item) => item.text);

describe("captures waiting on the phone", () => {
  it("keeps each account's apart, with the moment it was written", () => {
    expect(keepForLater("lucia", { text: "junta mañana", from: "voice" }, new Date("2026-12-09T18:00:00Z"))).toBe(true);
    expect(waitingFor("lucia")).toMatchObject([{ text: "junta mañana", from: "voice", captured_at: "2026-12-09T18:00:00.000Z" }]);
    expect(waitingFor("mariana")).toEqual([]);
  });

  it("says so when it can't be kept, and survives whatever is stored", () => {
    full = true;
    expect(keepForLater("lucia", { text: "x" })).toBe(false);
    full = false;
    stored.set("kooki.outbox.lucia", "{broken");
    expect(waitingFor("lucia")).toEqual([]);
    stored.set("kooki.outbox.lucia", JSON.stringify([null, { id: 1 }]));
    expect(waitingFor("lucia")).toEqual([]);
    for (let i = 0; i < 50; i++) expect(keepForLater("diego", { text: `${i}` })).toBe(true);
    expect(keepForLater("diego", { text: "51" })).toBe(false);
  });

  it("sends oldest first and stops at the first one that can't go, keeping the rest", async () => {
    for (const text of ["uno", "dos", "tres"]) keepForLater("lucia", { text });
    const send = vi.fn().mockResolvedValueOnce("kept").mockResolvedValueOnce("stopped");
    expect(await sendWaiting("lucia", send)).toEqual({ sent: 1, partly: false });
    expect(texts("lucia")).toEqual(["dos", "tres"]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith("lucia", expect.objectContaining({ text: "uno" }));
    send.mockResolvedValueOnce("partly").mockResolvedValueOnce("kept");
    expect(await sendWaiting("lucia", send)).toEqual({ sent: 2, partly: true });
    expect(stored.has("kooki.outbox.lucia")).toBe(false);
  });

  it("keeps a capture written while the round is going", async () => {
    keepForLater("lucia", { text: "uno" });
    const send = vi.fn().mockImplementationOnce(async () => {
      keepForLater("lucia", { text: "dos" });
      return "kept";
    });
    send.mockResolvedValueOnce("stopped");
    await sendWaiting("lucia", send);
    expect(texts("lucia")).toEqual(["dos"]);
  });

  it("leaves the round to another tab that is already sending", async () => {
    keepForLater("lucia", { text: "uno" });
    vi.stubGlobal("navigator", { locks: { request: async (_name: string, _options: unknown, run: (lock: null) => unknown) => run(null) } });
    const send = vi.fn();
    expect(await sendWaiting("lucia", send)).toEqual({ sent: 0, partly: false });
    expect(send).not.toHaveBeenCalled();
  });

  it("leaves nothing behind when the account logs out or someone else uses the phone", () => {
    stored.set("kooki.locale", "es");
    rememberAccount("lucia");
    expect(knownAccount()).toBe("lucia");
    keepForLater("lucia", { text: "uno" });
    rememberAccount("lucia");
    expect(texts("lucia")).toEqual(["uno"]);
    rememberAccount("mariana");
    expect(texts("lucia")).toEqual([]);
    keepForLater("mariana", { text: "dos" });
    clearOutbox();
    expect([...stored.keys()]).toEqual(["kooki.locale"]);
  });
});
