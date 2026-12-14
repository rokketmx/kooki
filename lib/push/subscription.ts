import { z } from "zod";
import { routing } from "@/i18n/routing";
import { PUSH_REASONS, PUSH_STEPS } from "./problem";

// A browser's Web Push subscription as PushSubscription.toJSON() gives it (POST /api/push/subscribe).
// The server will POST to the endpoint every day, so it must belong to a push service the browsers use:
// anything else (an internal address, a site of the caller's) is refused, so the daily job can't be
// turned against another host.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /\.notify\.windows\.com$/];

export function knownPushService(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "") return false;
  return PUSH_HOSTS.some((host) => host.test(url.hostname));
}

// base64url, as the browser encodes the keys.
const key = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9_-]+={0,2}$/);

export const subscriptionInput = z.strictObject({
  endpoint: z.string().max(1000).refine(knownPushService),
  keys: z.strictObject({ p256dh: key(200), auth: key(100) }),
  locale: z.enum(routing.locales),
});

export type SubscriptionInput = z.infer<typeof subscriptionInput>;

// What stopped a device from turning the daily card on (POST /api/push/problem).
export const problemInput = z.strictObject({ step: z.enum(PUSH_STEPS), reason: z.enum(PUSH_REASONS) });

export const localeInput = z.strictObject({ endpoint: z.string().max(1000), locale: z.enum(routing.locales) });

export const unsubscribeInput = z.strictObject({ endpoint: z.string().max(1000) });
