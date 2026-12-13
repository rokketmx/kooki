import { withDatabase } from "@/lib/db/client";
import { purgeOldPhotos } from "@/lib/photos/store";

// The daily job's clean-up (POST /api/cron/daily): what the privacy notice keeps for 30 days goes, also
// for accounts that stopped using kooki (their own requests purge it otherwise). Server bookkeeping as
// the table owner; it only deletes by age and returns counts, never rows.

const KEEP_DAYS = 30;

export type Purged = { events: number; quota: number; usage: number; demo_sessions: number; signup_attempts: number; photos: number };

export async function purgeExpired(): Promise<Purged> {
  const counts = await withDatabase(async (db) => {
    const { rows } = await db.query<Omit<Purged, "photos">>(
      `with events as (
         delete from public.interaction_events where at < now() - make_interval(days => $1) returning 1
       ), quota as (
         delete from public.user_quota where day < current_date - $1::int returning 1
       ), usage as (
         delete from public.daily_usage where day < current_date - $1::int returning 1
       ), demo as (
         delete from public.demo_sessions where created_at < now() - interval '24 hours' returning 1
       ), signups as (
         delete from public.signup_attempts where window_start < now() - interval '24 hours' returning 1
       )
       select (select count(*) from events)::int as events, (select count(*) from quota)::int as quota,
              (select count(*) from usage)::int as usage, (select count(*) from demo)::int as demo_sessions,
              (select count(*) from signups)::int as signup_attempts`,
      [KEEP_DAYS],
    );
    return rows[0];
  });
  return { ...counts, photos: await purgeOldPhotos() };
}
