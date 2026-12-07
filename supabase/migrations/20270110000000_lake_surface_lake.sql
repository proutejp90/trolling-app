-- One surface grid a lake (docs/LAKES-WALLEYE-SPEC.md, sections 2 and 4): the lake model job runs once per active lake
-- and tags what it posts with the lake. Every grid stored so far is Lake Michigan's.
alter table public.lake_surface add column if not exists lake_id text not null default 'michigan' references public.lakes (id);
create unique index if not exists lake_surface_lake_valid on public.lake_surface (lake_id, valid_at);
