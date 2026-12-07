-- Two lakes' grids share a run time, so a grid is no longer unique by time alone. This goes on after the code that
-- writes by lake and time is live: the code before it wrote by time alone and needs the old rule until then.
alter table public.lake_surface drop constraint if exists lake_surface_valid_at_key;
