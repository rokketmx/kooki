import { createHmac } from "node:crypto";
import { withDatabase } from "@/lib/db/client";
import { requireEnv } from "@/lib/env";

const SIGNUPS_PER_IP_PER_HOUR = 5;

// The IP is never stored: only an HMAC keyed with a server secret, so the table can't be reversed.
export function hashIp(ip: string): string {
  return createHmac("sha256", requireEnv("RATE_LIMIT_SECRET")).update(ip).digest("hex");
}

// Counts one sign-up attempt for this IP in the current hour and says whether it is within the cap.
// One round trip: drops rows older than 24 h, then upserts the counter.
export async function takeSignupSlot(ip: string): Promise<boolean> {
  const ipHmac = hashIp(ip);
  return withDatabase(async (client) => {
    const { rows } = await client.query<{ attempts: number }>(
      `with cleanup as (
         delete from public.signup_attempts where window_start < now() - interval '24 hours'
       )
       insert into public.signup_attempts (ip_hmac, window_start)
       values ($1, date_trunc('hour', now()))
       on conflict (ip_hmac, window_start)
         do update set attempts = public.signup_attempts.attempts + 1
       returning attempts`,
      [ipHmac],
    );
    return (rows[0]?.attempts ?? Infinity) <= SIGNUPS_PER_IP_PER_HOUR;
  });
}
