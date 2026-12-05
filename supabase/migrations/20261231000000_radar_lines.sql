-- The radar card's summary line per port (docs/WEATHER-RADAR.md, 4). The conditions job writes it; requests read it.
-- `frames` keeps the sampled forecast frames so the line can move on with the clock between model runs.
create table if not exists public.radar_lines (
  port_id uuid primary key references public.ports (id) on delete cascade,
  kind text check (kind in ('dry', 'rain', 'snow', 'storms', 'storms_near')),
  source text check (source in ('model', 'live')),
  at timestamptz,
  hours integer,
  run_at timestamptz,
  live_at timestamptz,
  storm_miles integer,
  storm_bearing text,
  frames jsonb not null default '[]'::jsonb,
  checked_at timestamptz not null default now()
);
alter table public.radar_lines enable row level security;

insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('radar_near_miles', '10', 'mi', false, 'The radar summary line samples the forecast frames at the port and within this distance of it.'),
  ('radar_storm_miles', '25', 'mi', false, 'Heavy returns on live radar within this distance of the port make the line "Storms near now".'),
  ('radar_light_dbz', '20', 'dBZ', false, 'A forecast frame at or above this, near the port, counts as light rain or snow.'),
  ('radar_heavy_dbz', '45', 'dBZ', false, 'At or above this counts as heavy: storms.')
on conflict (name) do nothing;
