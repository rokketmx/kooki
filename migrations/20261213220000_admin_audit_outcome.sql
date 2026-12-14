-- How an admin action ended (lib/admin/audit.ts). The row is written before the action and gets its
-- outcome after; null is an attempt whose end nobody knows (and every row from before this column).
-- No grants change: the table stays out of reach of the Data API.
alter table public.admin_audit add column outcome text check (outcome in ('done', 'failed'));
