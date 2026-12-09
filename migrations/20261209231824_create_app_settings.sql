-- create app settings
-- The daily caps (ARCHITECTURE §6 and §11) move from environment variables to the database, so changing
-- one doesn't take a deploy, and the admin panel can show each count against its cap (USER-FLOWS H).
-- Only server code (db-js, as the owner: lib/quota.ts) and admin_metrics() read it: RLS on, no grants
-- or policies. Until /admin/settings exists, a cap is changed with SQL from Jaime's terminal.
create table public.app_settings (
  key        text primary key check (key in (
               'user_daily_turn_cap',
               'user_daily_photo_cap',
               'global_daily_turn_cap',
               'demo_session_turn_cap',
               'demo_daily_turn_cap'
             )),
  value      integer not null check (value between 1 and 100000),
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;

-- The values the environment variables had by default. An install that changed one sets it again here.
insert into public.app_settings (key, value) values
  ('user_daily_turn_cap', 60),
  ('user_daily_photo_cap', 20),
  ('global_daily_turn_cap', 400),
  ('demo_session_turn_cap', 20),
  ('demo_daily_turn_cap', 500);

-- The admin panel's numbers, now with today's turns (accounts and demo, each with its cap), demo
-- sessions opened today and photos kept. "Today" is the UTC day, the one the caps count on. Still counts
-- only, never a row.
create or replace function public.admin_metrics() returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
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
    'active_7d', (select count(distinct m.user_id) from public.memory_docs m where m.updated_at > now() - interval '7 days'),
    'turns_today', coalesce((select d.count from public.daily_usage d where d.day = today and d.scope = 'turn'), 0),
    'turns_cap', (select s.value from public.app_settings s where s.key = 'global_daily_turn_cap'),
    'demo_turns_today', coalesce((select d.count from public.daily_usage d where d.day = today and d.scope = 'demo'), 0),
    'demo_turns_cap', (select s.value from public.app_settings s where s.key = 'demo_daily_turn_cap'),
    'demo_sessions_today', (select count(*) from public.demo_sessions ds where ds.created_at >= today::timestamp at time zone 'utc'),
    'photos_stored', (select count(*) from public.photos p where p.created_at > now() - interval '30 days')
  );
end;
$$;
