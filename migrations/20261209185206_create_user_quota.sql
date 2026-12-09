-- create user quota
-- Per-account daily caps (ARCHITECTURE §11): AI turns now, photos with H2b. Only server code (db-js,
-- as the owner) reads and bumps it, atomically, before each model call: RLS on, no grants or policies,
-- so nobody can reset their own count through the Data API. Rows go with the user (cascade).
create table public.user_quota (
  user_id text not null references auth."user"(id) on delete cascade,
  day     date not null,
  turns   integer not null default 0 check (turns >= 0),
  photos  integer not null default 0 check (photos >= 0),
  primary key (user_id, day)
);

alter table public.user_quota enable row level security;

create index user_quota_day_idx on public.user_quota (day);
