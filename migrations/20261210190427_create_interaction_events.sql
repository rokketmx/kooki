-- create interaction events
-- What "Lo que aprendí de ti" learns from (ARCHITECTURE §12): the kind of interaction and when, never
-- what was said. Only server code (db-js, as the owner, lib/events.ts) inserts, with a daily cap per
-- account, so nobody can fill the table through the Data API. A person can read their own rows (the
-- export carries them); nobody updates or deletes them by hand. Rows go with the user (cascade) and are
-- purged after 30 days.
create table public.interaction_events (
  id        bigint generated always as identity primary key,
  user_id   text not null references auth."user"(id) on delete cascade,
  type      text not null check (type in (
              'app_open', 'capture', 'hint_shown', 'hint_accepted', 'hint_dismissed',
              'breakdown_requested', 'breakdown_first_step_only', 'meal_logged',
              'followup_replied', 'push_opened', 'learned_accepted', 'learned_rejected')),
  -- Which kind of hint, only for the hint_* types: a code word from lib/proactive.ts, never text.
  hint_type text check (hint_type ~ '^[a-z_]{1,40}$'),
  at        timestamptz not null default now(),
  check ((hint_type is not null) = (type in ('hint_shown', 'hint_accepted', 'hint_dismissed')))
);

create index interaction_events_user_at_idx on public.interaction_events (user_id, at);

alter table public.interaction_events enable row level security;

grant select on public.interaction_events to authenticated;

create policy "interaction_events: read own" on public.interaction_events
  for select to authenticated
  using (user_id = (select auth.uid()));
