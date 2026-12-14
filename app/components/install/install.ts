"use client";

// Putting kooki on the home screen. Chrome, Edge and Samsung Internet hand over their own install
// dialog (beforeinstallprompt), which one tap opens; iPhone and iPad only do it from the Share menu.

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// "manual": the browser gave no dialog. It may still have the option in its menu, or kooki is already
// installed and this is a browser tab.
export type InstallWay = "installed" | "prompt" | "apple" | "manual";

// When the person said "Not now" on the home screen's card: it stays away for 14 days.
const PASSED_KEY = "kooki.install.passed";
const ASK_AGAIN_MS = 14 * 24 * 3600 * 1000;

let offered: InstallPrompt | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

export function standalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

// iPadOS says it's a Mac with touch.
export function appleMobile(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

// The browser offers its dialog once, soon after the page loads: it's kept for the person's tap.
export function listenForInstall(): () => void {
  const onOffer = (event: Event) => {
    event.preventDefault();
    offered = event as InstallPrompt;
    changed();
  };
  const onInstalled = () => {
    offered = null;
    installed = true;
    changed();
  };
  window.addEventListener("beforeinstallprompt", onOffer);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    window.removeEventListener("beforeinstallprompt", onOffer);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

export function onInstallChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function installWay(): InstallWay {
  if (installed || standalone()) return "installed";
  if (offered) return "prompt";
  return appleMobile() ? "apple" : "manual";
}

// Opens the browser's dialog. It can be used once; the browser offers another later on.
export async function install(): Promise<boolean> {
  const prompt = offered;
  if (!prompt) return false;
  offered = null;
  try {
    await prompt.prompt();
    return (await prompt.userChoice).outcome === "accepted";
  } catch {
    return false;
  } finally {
    changed();
  }
}

export function mayOfferInstall(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(PASSED_KEY) ?? 0) > ASK_AGAIN_MS;
  } catch {
    // Without storage "Not now" wouldn't last: better not to offer it. Settings has it.
    return false;
  }
}

export function passInstall(): void {
  try {
    localStorage.setItem(PASSED_KEY, String(Date.now()));
  } catch {
    // Nothing to remember it with.
  }
  changed();
}
