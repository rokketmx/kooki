-- create archive docs
-- Soft delete (DECISIONS 2026-12-09): an item the assistant archives leaves its memory document and
-- waits here, out of the prompt, until the person restores it or deletes it for good from "Mi memoria".
-- One row per item. `place` is the list it came from (or the day, for a meal) so a restore puts it
-- back where it was. `reason` is "assistant" today; "age" arrives with the 30-day archiving (H3).
-- Each user reaches only their own rows; nobody edits an archived item, it's restored or deleted.
create table public.archive_docs (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null default auth.uid() references auth."user"(id) on delete cascade,
  doc         text not null check (doc in (
                'groceries', 'household', 'family', 'followups',
                'nutrition_log', 'calendar_context', 'parking_lot')),
  place       text not null check (place ~ '^[a-z_]{1,16}$' or place ~ '^\d{4}-\d{2}-\d{2}$'),
  item        jsonb not null
                check (jsonb_typeof(item) = 'object' and coalesce(jsonb_typeof(item -> 'id'), '') = 'string'
                       and octet_length(item::text) <= 4096),
  reason      text not null default 'assistant' check (reason in ('assistant', 'age')),
  archived_at timestamptz not null default now()
);

create index archive_docs_user_idx on public.archive_docs (user_id, archived_at desc);

-- At most 500 archived items per account (a turn archives at most 2, so it takes months to get here),
-- so nobody can fill the plan's 1 GB through the Data API. The lock serializes one person's inserts,
-- so two at once can't both slip past the cap. At the cap the turn just doesn't archive.
create function public.archive_docs_cap() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('archive_docs:' || new.user_id));
  if (select count(*) from public.archive_docs where user_id = new.user_id) >= 500 then
    raise exception 'archive_docs: cap reached' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger archive_docs_cap before insert on public.archive_docs
  for each row execute function public.archive_docs_cap();

alter table public.archive_docs enable row level security;

grant select, insert, delete on public.archive_docs to authenticated;

create policy "archive_docs: read own" on public.archive_docs
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "archive_docs: insert own" on public.archive_docs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "archive_docs: delete own" on public.archive_docs
  for delete to authenticated
  using (user_id = (select auth.uid()));
