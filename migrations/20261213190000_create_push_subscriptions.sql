-- create push subscriptions
-- The daily card by Web Push (USER-FLOWS E3–E4, ARCHITECTURE §10). One row per device that opted in.
-- Only server code (db-js, as the owner, lib/push/store.ts) reads and writes them, after validating the
-- endpoint against the known push services: RLS on, no grants or policies, so nobody reads another
-- person's keys or plants an endpoint through the Data API. Rows go with the user (cascade); the daily
-- send drops the ones the push service says are gone (404/410).
create table public.push_subscriptions (
  endpoint   text primary key check (length(endpoint) <= 1000),
  user_id    text not null references auth."user"(id) on delete cascade,
  p256dh     text not null check (length(p256dh) <= 200),
  auth       text not null check (length(auth) <= 100),
  -- The language the notification is written in: the one the screen had when the person opted in.
  locale     text not null check (locale in ('en', 'es')),
  created_at timestamptz not null default now()
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
