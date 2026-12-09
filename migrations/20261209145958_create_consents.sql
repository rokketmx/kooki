-- create consents
-- Onboarding consents (USER-FLOWS B2 and B6) as evidence under the LFPDPPP. Only server code (db-js, as
-- the owner) writes them, from POST /api/onboarding with the server's clock: the person can read their
-- own row but can't create or change it, so a timestamp here was never typed by a client.
-- The row goes with the user (cascade). No age is stored, only that 18+ was confirmed.
create table public.consents (
  user_id              text primary key references auth."user"(id) on delete cascade,
  adult_confirmed_at   timestamptz not null,
  sensitive_consent_at timestamptz not null,
  privacy_version      text not null check (char_length(privacy_version) between 1 and 32),
  updated_at           timestamptz not null default now()
);

alter table public.consents enable row level security;

grant select on public.consents to authenticated;

create policy "consents: read own" on public.consents
  for select to authenticated
  using (user_id = (select auth.uid()));
