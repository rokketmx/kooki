-- create photos
-- The photos kooki keeps in the private S3 bucket (ARCHITECTURE §7): the object key is photos/<id>.jpg,
-- so the row holds no personal data. Only server code (db-js, as the owner) inserts and deletes rows,
-- after it has stored or removed the object, so nobody can fill this table through the Data API.
-- A person can read their own rows ("Ver foto" checks ownership through them). Rows go with the user
-- (cascade); their objects are deleted first by the account deletion. The bucket's lifecycle removes
-- objects after 30 days, and rows older than that are purged on the next insert.
create table public.photos (
  id         uuid primary key,
  user_id    text not null references auth."user"(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index photos_user_idx on public.photos (user_id, created_at);

alter table public.photos enable row level security;

grant select on public.photos to authenticated;

create policy "photos: read own" on public.photos
  for select to authenticated
  using (user_id = (select auth.uid()));
