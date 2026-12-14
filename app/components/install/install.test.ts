import { beforeEach, describe, expect, it, vi } from "vitest";

const ANDROID = { userAgent: "Mozilla/5.0 (Linux; Android 15) Chrome/143.0", maxTouchPoints: 5 };
const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari/604.1", maxTouchPoints: 5 };
const MAC = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15", maxTouchPoints: 0 };

let browser: EventTarget;
let asApp: boolean;
let stored: Map<string, string>;

// Each test gets its own copy: the module keeps the browser's one offer.
async function load() {
  vi.resetModules();
  const loaded = await import("./install");
  loaded.listenForInstall();
  return loaded;
}
function offer(outcome: "accepted" | "dismissed") {
  const prompt = vi.fn(async () => undefined);
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt, userChoice: Promise.resolve({ outcome }) });
  browser.dispatchEvent(event);
  return { event, prompt };
}

beforeEach(() => {
  browser = new EventTarget();
  asApp = false;
  stored = new Map();
  vi.stubGlobal("window", Object.assign(browser, { matchMedia: () => ({ matches: asApp }) }));
  vi.stubGlobal("navigator", ANDROID);
  vi.stubGlobal("localStorage", { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) });
  return () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  };
});

describe("installWay", () => {
  it("has a button only once the browser offers its dialog, and tells the screen", async () => {
    const { installWay, onInstallChange } = await load();
    const listener = vi.fn();
    onInstallChange(listener);
    expect(installWay()).toBe("manual");
    expect(offer("accepted").event.defaultPrevented).toBe(true);
    expect(installWay()).toBe("prompt");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("explains the Share menu on iPhone and iPad, not on a Mac", async () => {
    const { installWay } = await load();
    vi.stubGlobal("navigator", IPHONE);
    expect(installWay()).toBe("apple");
    vi.stubGlobal("navigator", { ...MAC, maxTouchPoints: 5 });
    expect(installWay()).toBe("apple");
    vi.stubGlobal("navigator", MAC);
    expect(installWay()).toBe("manual");
  });

  it("is installed inside the app, on iPhone too, and right after installing", async () => {
    const { installWay } = await load();
    browser.dispatchEvent(new Event("appinstalled"));
    expect(installWay()).toBe("installed");
    const again = await load();
    expect(again.installWay()).toBe("manual");
    asApp = true;
    expect(again.installWay()).toBe("installed");
    asApp = false;
    vi.stubGlobal("navigator", { ...IPHONE, standalone: true });
    expect(again.installWay()).toBe("installed");
  });
});

describe("install", () => {
  it("opens the browser's dialog once and says what the person chose", async () => {
    const { install, installWay } = await load();
    expect(await install()).toBe(false);
    const { prompt } = offer("accepted");
    expect(await install()).toBe(true);
    expect(await install()).toBe(false);
    expect(prompt).toHaveBeenCalledTimes(1);
    offer("dismissed");
    expect(await install()).toBe(false);
    expect(installWay()).toBe("manual");
  });
});

describe("not now", () => {
  it("keeps the card away for 14 days", async () => {
    vi.useFakeTimers();
    const { mayOfferInstall, passInstall } = await load();
    expect(mayOfferInstall()).toBe(true);
    passInstall();
    expect(mayOfferInstall()).toBe(false);
    vi.advanceTimersByTime(15 * 24 * 3600 * 1000);
    expect(mayOfferInstall()).toBe(true);
  });

  it("doesn't offer it when the browser can't remember the answer", async () => {
    const { mayOfferInstall, passInstall } = await load();
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    expect(() => passInstall()).not.toThrow();
    expect(mayOfferInstall()).toBe(false);
  });
});
