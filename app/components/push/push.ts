"use client";

// The daily card by Web Push in the browser (USER-FLOWS E3–E4): what this device can do, and opting in
// or out. The subscription lives in the browser and, for sending, on the server (POST/DELETE
// /api/push/subscribe); nothing else about it is kept.

export type PushSupport = "ready" | "install" | "denied" | "unsupported";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
// When kooki last offered the push and the person passed (or the browser refused): not again for 14 days.
const ASKED_KEY = "kooki.push.asked";
const ASK_AGAIN_MS = 14 * 24 * 3600 * 1000;

function standalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

// iPhone and iPad (iPadOS says it's a Mac with touch) only get push once kooki is on the home screen.
function appleMobile(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

export function pushSupport(): PushSupport {
  if (!PUBLIC_KEY || !("serviceWorker" in navigator)) return "unsupported";
  if (appleMobile() && !standalone()) return "install";
  if (!("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return Notification.permission === "denied" ? "denied" : "ready";
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export function mayOffer(): boolean {
  const asked = Number(localStorage.getItem(ASKED_KEY) ?? 0);
  return Date.now() - asked > ASK_AGAIN_MS;
}

export function passOffer(): void {
  localStorage.setItem(ASKED_KEY, String(Date.now()));
}

function applicationServerKey(): Uint8Array<ArrayBuffer> {
  const base64 = (PUBLIC_KEY + "=".repeat((4 - (PUBLIC_KEY.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

// "on": subscribed here and on the server. "declined": the person or the browser said no (not asked
// again for 14 days). "failed": anything else; nothing changed that the person has to undo.
export async function turnOn(locale: string): Promise<"on" | "declined" | "failed"> {
  try {
    if ((await Notification.requestPermission()) !== "granted") {
      passOffer();
      return "declined";
    }
    const registration = await navigator.serviceWorker.ready;
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey() }));
    const response = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...subscription.toJSON(), expirationTime: undefined, locale }),
    });
    if (response.ok) return "on";
    await subscription.unsubscribe();
    return "failed";
  } catch {
    return "failed";
  }
}

export async function turnOff(): Promise<boolean> {
  try {
    const subscription = await currentSubscription();
    if (!subscription) return true;
    const response = await fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });
    if (!response.ok) return false;
    await subscription.unsubscribe();
    return true;
  } catch {
    return false;
  }
}
