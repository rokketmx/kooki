-- create admin tables
-- USER-FLOWS H: the admin sees aggregates only and manages accounts; never memory, events or photos.

-- Who is an admin. Jaime adds the first row with SQL from his terminal (never in a migration: no ids
-- or emails in the repo). A person can read only their own row, which tells the app whether they are
-- an admin; nobody can add, change or remove rows through the Data API.
create table public.app_admins (
  user_id    text primary key references auth."user"(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;

grant select on public.app_admins to authenticated;

create policy "app_admins: read own" on public.app_admins
  for select to authenticated
  using (user_id = (select auth.uid()));

-- What an admin did to whose account, and when. Written only by server code (db-js, as the owner):
-- RLS on, no grants and no policies, so the Data API can't read or forge it. target_id has no
-- foreign key on purpose: the record of a deletion outlives the deleted account.
create table public.admin_audit (
  id        bigint generated always as identity primary key,
  admin_id  text references auth."user"(id) on delete set null,
  action    text not null check (action in ('block', 'unblock', 'delete')),
  target_id text not null check (char_length(target_id) between 1 and 64),
  at        timestamptz not null default now()
);

alter table public.admin_audit enable row level security;

create index admin_audit_at_idx on public.admin_audit (at);

-- The admin panel's numbers. Definer, so it can count over rows the admin can't read; it checks the
-- caller is an admin and returns counts only, never a row.
create function public.admin_metrics() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.app_admins where user_id = (select auth.uid())) then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'users_total', (select count(*) from auth."user"),
    'signups_by_day', (
      select coalesce(jsonb_agg(jsonb_build_object('day', day, 'count', total) order by day), '[]'::jsonb)
      from (
        select (u."createdAt" at time zone 'America/Mexico_City')::date as day, count(*) as total
        from auth."user" u
        where u."createdAt" > now() - interval '14 days'
        group by 1
      ) days
    ),
    'onboarded', (select count(*) from public.consents),
    'active_7d', (select count(distinct m.user_id) from public.memory_docs m where m.updated_at > now() - interval '7 days')
  );
end;
$$;

revoke execute on function public.admin_metrics() from public, anon;
grant execute on function public.admin_metrics() to authenticated;
