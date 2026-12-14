import { execFileSync } from "node:child_process";
import { PRIVACY_VERSION } from "@/lib/memory/profile";

// SQL on the local stack as the table owner (`aws amplifygen3 local db query`), for seeding rows the
// way server code writes them. Test-only: ids are checked before they go into the statement.
function localSql(sql: string): void {
  execFileSync("aws", ["amplifygen3", "local", "db", "query", sql], { stdio: "ignore" });
}

function safeId(userId: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(userId)) throw new Error("unexpected user id shape");
  return userId;
}

// What Jaime does by hand in production: make an account an admin.
export function grantAdmin(userId: string): void {
  localSql(`insert into public.app_admins (user_id) values ('${safeId(userId)}')`);
}

export function seedConsent(userId: string): void {
  localSql(
    `insert into public.consents (user_id, adult_confirmed_at, sensitive_consent_at, privacy_version)
     values ('${safeId(userId)}', now(), now(), '${PRIVACY_VERSION}')`,
  );
}

// A new privacy notice came out after this person onboarded.
export function outdateConsent(userId: string): void {
  localSql(`update public.consents set privacy_version = 'older' where user_id = '${safeId(userId)}'`);
}

export function seedPhoto(userId: string, id: string): void {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("unexpected photo id shape");
  localSql(`insert into public.photos (id, user_id) values ('${id}', '${safeId(userId)}')`);
}

export function seedAudit(adminId: string): void {
  localSql(`insert into public.admin_audit (admin_id, action, target_id) values ('${safeId(adminId)}', 'block', 'x')`);
}

export function seedQuota(userId: string): void {
  localSql(`insert into public.user_quota (user_id, day, turns) values ('${safeId(userId)}', current_date, 3)`);
}

export function seedUsage(): void {
  localSql(
    `insert into public.daily_usage (day, scope, count) values (current_date, 'demo', 1), (current_date, 'push', 1)
     on conflict (day, scope) do nothing;
     insert into public.demo_sessions (id, ip_hmac) values ('6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b', 'rls-test')
     on conflict (id) do nothing`,
  );
}

// What Jaime does by hand until /admin/settings exists: change a daily cap.
export function setCap(key: string, value: number): void {
  if (!/^[a-z_]+$/.test(key) || !Number.isInteger(value)) throw new Error("unexpected cap");
  localSql(`update public.app_settings set value = ${value}, updated_at = now() where key = '${key}'`);
}

export function seedEvent(userId: string): void {
  localSql(`insert into public.interaction_events (user_id, type) values ('${safeId(userId)}', 'capture')`);
}

// Days away (USER-FLOWS D6): every memory document as if it last changed `days` days ago.
export function ageMemory(userId: string, days: number): void {
  if (!Number.isInteger(days)) throw new Error("unexpected days");
  localSql(`update public.memory_docs set updated_at = now() - interval '${days} days' where user_id = '${safeId(userId)}'`);
}

export function seedPushSubscription(userId: string): void {
  localSql(
    `insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, locale)
     values ('https://fcm.googleapis.com/fcm/send/rls-${safeId(userId)}', '${safeId(userId)}', 'p', 'a', 'es')`,
  );
}
