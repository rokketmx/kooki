-- daily usage push scope
-- One more scope in daily_usage: `push`, the day's card sent by push (lib/push/store.ts claimDay). The row
-- is the claim, so a second call on the same day sends nothing. RLS stays on, with no grants or policies.
alter table public.daily_usage drop constraint daily_usage_scope_check;
alter table public.daily_usage add constraint daily_usage_scope_check check (scope in ('turn', 'demo', 'push'));
