-- The lake map's ports, ready-made: one row a lake, filled by a scheduled job after each refresh, so a visitor's map
-- reads one row and does not build a plan for every port. An admin's map, and a row too old, are still built live.
create table if not exists public.lake_overviews (
  lake_id text primary key references public.lakes (id) on delete cascade,
  built_at timestamptz not null,
  ports jsonb not null,
  updated_at text
);
alter table public.lake_overviews enable row level security;
create policy lake_overviews_read on public.lake_overviews for select using (true);
