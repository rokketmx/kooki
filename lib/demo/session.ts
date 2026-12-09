import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { hashIp } from "@/lib/auth/signup-limit";
import { withDatabase } from "@/lib/db/client";
import { requireEnv } from "@/lib/env";

// Demo sessions (ARCHITECTURE §6): no account, so the cap needs something to count against. The cookie
// carries a random id and an HMAC of it (DEMO_SESSION_SECRET), so nobody can make up ids; the turn count
// lives in demo_sessions, so dropping the cookie doesn't refill it, and new sessions are capped per IP.
export const DEMO_COOKIE = "kooki_demo";
export const DEMO_SESSION_SECONDS = 24 * 60 * 60;
// One IP can't drain the demo's global cap on its own: at most 3 sessions an hour and 6 a day (20 turns
// each). Past that the demo carries on with scripted replies.
const SESSIONS_PER_IP_PER_HOUR = 3;
const SESSIONS_PER_IP_PER_DAY = 6;
const MAX_COOKIE = 128;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function mac(id: string): string {
  return createHmac("sha256", requireEnv("DEMO_SESSION_SECRET")).update(`demo:${id}`).digest("base64url");
}

export function signSession(id: string): string {
  return `${id}.${mac(id)}`;
}

// The session id when the cookie is one we signed, otherwise null.
export function readSession(value: string | undefined): string | null {
  if (!value || value.length > MAX_COOKIE) return null;
  const [id, signature, extra] = value.split(".");
  if (extra !== undefined || !id || !signature || !UUID.test(id)) return null;
  const expected = Buffer.from(mac(id));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected) ? id : null;
}

// A new session for this IP, or null past its caps. One round trip: drops sessions older than 24 h, then
// inserts only while the IP is under both caps (the rows left are the last 24 h).
export async function openSession(ip: string): Promise<string | null> {
  const id = randomUUID();
  const ipHmac = hashIp(ip);
  return withDatabase(async (client) => {
    const { rowCount } = await client.query(
      `with cleanup as (
         delete from public.demo_sessions where created_at < now() - interval '24 hours'
       )
       insert into public.demo_sessions (id, ip_hmac)
       select $1, $2
       where (select count(*) from public.demo_sessions
              where ip_hmac = $2 and created_at > now() - interval '1 hour') < $3
         and (select count(*) from public.demo_sessions
              where ip_hmac = $2 and created_at > now() - interval '24 hours') < $4`,
      [id, ipHmac, SESSIONS_PER_IP_PER_HOUR, SESSIONS_PER_IP_PER_DAY],
    );
    return (rowCount ?? 0) > 0 ? id : null;
  });
}

// The session cookie's raw value, if the request carries one.
export function demoCookie(request: Request): string | undefined {
  for (const pair of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...value] = pair.trim().split("=");
    if (name === DEMO_COOKIE) return value.join("=");
  }
  return undefined;
}
