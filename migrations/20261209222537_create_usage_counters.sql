-- create usage counters
-- Global daily caps (ARCHITECTURE §6 and §11) and the demo's sessions. Only server code (db-js, as the
-- owner, lib/quota.ts) reads and bumps them, atomically, before each model call: RLS on, no grants or
-- policies, so nobody can reset a count through the Data API. Neither table holds content or an account.

-- One row per UTC day and scope: `turn` counts account turns (GLOBAL_DAILY_TURN_CAP), `demo` the
-- demo's turns (DEMO_DAILY_TURN_CAP).
create table public.daily_usage (
  day   date not null,
  scope text not null check (scope in ('turn', 'demo')),
  count integer not null default 0 check (count >= 0),
  primary key (day, scope)
);

alter table public.daily_usage enable row level security;

-- A demo session lives 24 h (POST /api/demo/session); its cookie carries the id and an HMAC of it.
-- ip_hmac is an HMAC of the IP with RATE_LIMIT_SECRET (never the IP), to cap new sessions per IP.
-- Rows older than 24 h are deleted when a new session is made.
create table public.demo_sessions (
  id         uuid primary key,
  ip_hmac    text not null,
  created_at timestamptz not null default now(),
  turns      integer not null default 0 check (turns >= 0)
);

alter table public.demo_sessions enable row level security;

create index demo_sessions_ip_created_idx on public.demo_sessions (ip_hmac, created_at);
create index demo_sessions_created_idx on public.demo_sessions (created_at);
