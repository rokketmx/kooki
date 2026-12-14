import { withDatabase } from "@/lib/db/client";
import { PRIVACY_VERSION } from "@/lib/memory/profile";
import type { SubscriptionInput } from "./subscription";

// public.push_subscriptions, as the table owner (server bookkeeping: device keys, never memory).

// A person rarely has more than a phone and a laptop; past this, the oldest device stops getting it.
const MAX_DEVICES = 5;

export type StoredSubscription = { endpoint: string; p256dh: string; auth: string; locale: "en" | "es" };

// Saves this device (again) for the person. An endpoint is one browser install, so if it belonged to
// another account on the same device, it moves to this one.
export async function saveSubscription(userId: string, sub: SubscriptionInput): Promise<void> {
  await withDatabase((db) =>
    db.query(
      `with saved as (
         insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, locale)
         values ($1, $2, $3, $4, $5)
         on conflict (endpoint) do update
           set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
               locale = excluded.locale, created_at = now()
         returning endpoint
       )
       delete from public.push_subscriptions
       where user_id = $2 and endpoint not in (select endpoint from saved)
         and endpoint not in (select endpoint from public.push_subscriptions
                              where user_id = $2 order by created_at desc limit $6 - 1)`,
      [sub.endpoint, userId, sub.keys.p256dh, sub.keys.auth, sub.locale, MAX_DEVICES],
    ),
  );
}

// The language of a device the person already has. False when it isn't theirs (or is gone): only turning
// the card on with a tap moves a device to another account.
export async function updateLocale(userId: string, endpoint: string, locale: StoredSubscription["locale"]): Promise<boolean> {
  return withDatabase(async (db) => {
    const { rowCount } = await db.query("update public.push_subscriptions set locale = $3 where user_id = $1 and endpoint = $2", [
      userId,
      endpoint,
      locale,
    ]);
    return (rowCount ?? 0) > 0;
  });
}

// Only the person's own device: an endpoint of someone else's stays.
export async function deleteSubscription(userId: string, endpoint: string): Promise<void> {
  await withDatabase((db) => db.query("delete from public.push_subscriptions where user_id = $1 and endpoint = $2", [userId, endpoint]));
}

// Only accounts that still hold both consents for the current notice: one that withdrew them (or hasn't
// accepted a new notice yet) gets nothing, though its device stays subscribed.
export async function allSubscriptions(): Promise<StoredSubscription[]> {
  return withDatabase(async (db) => {
    const { rows } = await db.query<StoredSubscription>(
      `select s.endpoint, s.p256dh, s.auth, s.locale
       from public.push_subscriptions s
       join public.consents c on c.user_id = s.user_id
       where c.adult_confirmed_at is not null and c.sensitive_consent_at is not null and c.privacy_version = $1`,
      [PRIVACY_VERSION],
    );
    return rows;
  });
}

export async function dropSubscriptions(endpoints: readonly string[]): Promise<void> {
  if (endpoints.length === 0) return;
  await withDatabase((db) => db.query("delete from public.push_subscriptions where endpoint = any($1::text[])", [endpoints]));
}

// Takes the day's one send. False when it was already taken: EventBridge retries a call that takes too
// long to answer, and that must not notify anyone twice.
export async function claimDay(day: string): Promise<boolean> {
  return withDatabase(async (db) => {
    const { rowCount } = await db.query(
      "insert into public.daily_usage (day, scope, count) values ($1, 'push', 1) on conflict (day, scope) do nothing",
      [day],
    );
    return rowCount === 1;
  });
}
