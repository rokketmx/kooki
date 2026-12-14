import webpush from "web-push";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import { log } from "@/lib/log";
import { localNow } from "@/lib/time";
import { allSubscriptions, claimDay, dropSubscriptions, type StoredSubscription } from "./store";

// The daily card by push (USER-FLOWS E4, POST /api/push/daily). The notification says the card is ready
// and opens kooki; what the day holds stays inside the app, so nothing from the person's memory shows
// on a locked screen or goes through the push service, and the server doesn't read anyone's memory.
// Never a guilt push ("you haven't come in 3 days" is out).

export type Vapid = { publicKey: string; privateKey: string; subject: string };
export type DailyResult = { sent: number; gone: number; failed: number } | { skipped: "not_morning" | "already_sent" };

const MESSAGES = { en, es } as const;
// Enough for a morning card; a phone that stays off longer than this doesn't get yesterday's.
const TTL_SECONDS = 6 * 3600;
const PARALLEL = 10;
// A morning card, or none: a call that comes late (a delayed schedule, a manual run) must not wake anyone.
const TIME_ZONE = "America/Mexico_City";
const MORNING = { from: 7 * 60, until: 11 * 60 };

export function payloadFor(locale: StoredSubscription["locale"]): string {
  const { title, body } = MESSAGES[locale].Push.notification;
  return JSON.stringify({ title, body, url: "/start?from=push" });
}

type Send = (sub: StoredSubscription) => Promise<"sent" | "gone" | "failed">;

function sender(vapid: Vapid): Send {
  return async (sub) => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payloadFor(sub.locale), {
        TTL: TTL_SECONDS,
        urgency: "normal",
        timeout: 10_000,
        vapidDetails: vapid,
      });
      return "sent";
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) return "gone";
      log.warn("push.send_failed", { status: status ?? null });
      return "failed";
    }
  };
}

export async function sendDaily(vapid: Vapid, at = new Date(), send: Send = sender(vapid)): Promise<DailyResult> {
  const now = localNow(at, TIME_ZONE);
  if (now.minutes < MORNING.from || now.minutes >= MORNING.until) return { skipped: "not_morning" };
  const subs = await allSubscriptions();
  // Taken after reading the devices, so a failed read can be retried, and before the first send.
  if (!(await claimDay(now.date))) return { skipped: "already_sent" };
  const result = { sent: 0, gone: 0, failed: 0 };
  const gone: string[] = [];
  for (let i = 0; i < subs.length; i += PARALLEL) {
    const batch = subs.slice(i, i + PARALLEL);
    const outcomes = await Promise.all(batch.map(send));
    outcomes.forEach((outcome, j) => {
      result[outcome]++;
      if (outcome === "gone") gone.push(batch[j].endpoint);
    });
  }
  await dropSubscriptions(gone);
  return result;
}
