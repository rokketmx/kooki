"use client";

// The daily card by Web Push in the browser (USER-FLOWS E3–E4): what this device can do, and opting in
// or out. The subscription lives in the browser and, for sending, on the server (POST/DELETE
// /api/push/subscribe); nothing else about it is kept.

import { PUSH_REASONS, type PushProblem } from "@/lib/push/problem";

export type PushSupport = "ready" | "install" | "denied" | "unsupported";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
// When kooki last offered the push and the person passed (or the browser refused): not again for 14 days.
const ASKED_KEY = "kooki.push.asked";
const ASK_AGAIN_MS = 14 * 24 * 3600 * 1000;
const READY_MS = 8_000;
const RETRY_MS = 1_000;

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

// `ready` never settles when the service worker couldn't be installed.
function workerReady(): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), READY_MS)),
  ]);
}

function reasonFor(error: unknown): PushProblem["reason"] {
  if (!(error instanceof Error)) return "other";
  return PUSH_REASONS.find((reason) => reason === error.name || reason === error.message) ?? "other";
}

// One try at getting this device subscribed here and on the server; null when it worked. `fresh` drops
// what an earlier try left behind.
async function subscribe(locale: string, fresh: boolean): Promise<PushProblem | null> {
  let step: PushProblem["step"] = "service_worker";
  try {
    const { pushManager } = await workerReady();
    step = "subscribe";
    if (fresh) await (await pushManager.getSubscription())?.unsubscribe();
    const subscription =
      (await pushManager.getSubscription()) ??
      (await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey() }));
    step = "save";
    const response = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...subscription.toJSON(), expirationTime: undefined, locale }),
    });
    return response.ok ? null : { step, reason: "refused" };
  } catch (error) {
    return { step, reason: reasonFor(error) };
  }
}

// "on": subscribed here and on the server. "declined": the person or the browser said no (not asked
// again for 14 days). "failed": it didn't work, nor on a second try; nothing changed that the person has to
// undo, and the server hears at which step.
export async function turnOn(locale: string): Promise<"on" | "declined" | "failed"> {
  try {
    if ((await Notification.requestPermission()) !== "granted") {
      passOffer();
      return "declined";
    }
    let problem = await subscribe(locale, false);
    // A worker that isn't there after READY_MS won't be a second later.
    if (problem && problem.reason !== "timeout") {
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      problem = await subscribe(locale, true);
    }
    if (!problem) return "on";
    void fetch("/api/push/problem", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(problem),
    }).catch(() => undefined);
    await (await currentSubscription())?.unsubscribe();
    return "failed";
  } catch {
    return "failed";
  }
}

// Whether the server still has this device for this person; it keeps the language in use. When it can't be
// asked (no connection, backend asleep, session over), what the browser knows stands.
export async function stillOn(locale: string): Promise<boolean> {
  const subscription = await currentSubscription().catch(() => null);
  if (!subscription) return false;
  try {
    const response = await fetch("/api/push/subscribe", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint, locale }),
    });
    return response.status !== 404;
  } catch {
    return true;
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
