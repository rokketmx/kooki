-- create memory docs
-- One JSON document per user and kind (the "files" of SPEC §5). Each user reaches only their own rows.
create table public.memory_docs (
  user_id    text not null default auth.uid() references auth."user"(id) on delete cascade,
  doc        text not null check (doc in (
               'profile_rules', 'groceries', 'household', 'family', 'followups',
               'nutrition_log', 'calendar_context', 'parking_lot', 'learned')),
  content    jsonb not null default '{}'::jsonb
               check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 4096),
  version    integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default now(),
  primary key (user_id, doc)
);

alter table public.memory_docs enable row level security;

grant select, insert, update, delete on public.memory_docs to authenticated;

create policy "memory_docs: read own" on public.memory_docs
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "memory_docs: insert own" on public.memory_docs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "memory_docs: update own" on public.memory_docs
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "memory_docs: delete own" on public.memory_docs
  for delete to authenticated
  using (user_id = (select auth.uid()));
