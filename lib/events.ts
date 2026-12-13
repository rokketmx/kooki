import { withDatabase } from "@/lib/db/client";
import { log } from "@/lib/log";
import { PRIVACY_VERSION } from "@/lib/memory/profile";
import type { HintType } from "@/lib/proactive";

// interaction_events (ARCHITECTURE §12): what "Lo que aprendí de ti" learns from. Only the kind of
// interaction and when, never content. Only server code writes them, as the table owner.

type EventType =
  | "app_open"
  | "capture"
  | "hint_shown"
  | "hint_accepted"
  | "hint_dismissed"
  | "breakdown_requested"
  | "breakdown_first_step_only"
  | "meal_logged";

export type NewEvent = { type: Exclude<EventType, `hint_${string}`> } | { type: Extract<EventType, `hint_${string}`>; hint: HintType };

// Far above what a person makes in a day (a turn makes at most 4 and the turn cap is 60), so it only
// stops a script filling the table.
const DAILY_EVENT_CAP = 300;
const KEEP_DAYS = 30;

// All or none of `events` go in, and only for an account with both consents for the current notice,
// not in fog mode (USER-FLOWS I8: nothing is learned from a heavy day) and under the daily cap. An
// app_open is kept at most once an hour, so reloading doesn't skew the learned times. One statement,
// so a request past the cap costs a single short query. It also drops
// the account's events older than 30 days (the privacy notice's retention; an account that stops using
// kooki is purged by the daily job, H3d). Never throws: losing an event must not cost the person their
// turn, so a failure is only logged. Returns how many rows went in.
export async function recordEvents(userId: string, events: readonly NewEvent[]): Promise<number> {
  if (events.length === 0) return 0;
  try {
    return await withDatabase(async (client) => {
      const { rowCount } = await client.query(
        `with expired as (
           delete from public.interaction_events where user_id = $1 and at < now() - interval '${KEEP_DAYS} days'
         )
         insert into public.interaction_events (user_id, type, hint_type)
         select $1, e.type, e.hint_type from unnest($2::text[], $3::text[]) as e(type, hint_type)
         where exists (select 1 from public.consents
                       where user_id = $1 and adult_confirmed_at is not null
                         and sensitive_consent_at is not null and privacy_version = $5)
           and not exists (select 1 from public.memory_docs
                           where user_id = $1 and doc = 'profile_rules' and content ->> 'low_energy' = 'true')
           and (select count(*) from public.interaction_events
                where user_id = $1 and at > now() - interval '1 day') + cardinality($2::text[]) <= $4
           and not (e.type = 'app_open' and exists (
                select 1 from public.interaction_events
                where user_id = $1 and type = 'app_open' and at > now() - interval '1 hour'))`,
        [userId, events.map((e) => e.type), events.map((e) => ("hint" in e ? e.hint : null)), DAILY_EVENT_CAP, PRIVACY_VERSION],
      );
      return rowCount ?? 0;
    });
  } catch (error) {
    log.warn("events.record_failed", { error, count: events.length });
    return 0;
  }
}
