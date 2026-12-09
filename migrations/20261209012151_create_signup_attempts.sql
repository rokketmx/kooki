-- create signup attempts
-- Per-IP sign-up counter for POST /api/auth/sign-up. Only server code (db-js) touches it:
-- RLS is on and no role the Data API serves gets a grant or a policy.
-- The IP is never stored: ip_hmac is an HMAC with a server secret. Rows older than 24 h are deleted on write.
create table public.signup_attempts (
  ip_hmac      text not null,
  window_start timestamptz not null,
  attempts     integer not null default 1 check (attempts >= 1),
  primary key (ip_hmac, window_start)
);

alter table public.signup_attempts enable row level security;

create index signup_attempts_window_start_idx on public.signup_attempts (window_start);
