-- W1 ports and stations: Saginaw Bay and Michigan's Lake Erie waters (docs/LAKES-WALLEYE-SPEC.md, sections 1, 3 and
-- 16 step 4). Lakes Huron and Erie stay off, so none of this shows or is fetched for until the owner turns a lake on.
-- The rows are seed/walleye/ports.ts and seed/walleye/stations.ts; tests/w1-ports.db.test.ts checks they match.

-- Where a port's coordinates came from, and when the owner checked them. Null means nobody has.
alter table public.ports add column if not exists coords_source text;
alter table public.ports add column if not exists coords_confirmed_at timestamptz;
comment on column public.ports.coords_confirmed_at is 'When the owner confirmed this port''s coordinates. Null: unconfirmed.';

insert into public.ports (name, state, lake, lat, lon, basin, jurisdiction, target_species, sort_north_south, coords_source) values
  ('Tawas', 'MI', 'huron', 44.2788, -83.4857, 'saginaw_outer', 'MI', '{walleye}', 1, 'Michigan DNR boating access site A-35-013, East Tawas'),
  ('Au Gres', 'MI', 'huron', 44.02681, -83.67924, 'saginaw_outer', 'MI', '{walleye}', 2, 'Michigan DNR boating access site A-06-001, Au Gres River Mouth'),
  ('Standish', 'MI', 'huron', 43.97668, -83.85637, 'saginaw_inner', 'MI', '{walleye}', 3, 'Michigan DNR boating access site A-06-005, Pine River Mouth'),
  ('Bay City', 'MI', 'huron', 43.64053, -83.85059, 'saginaw_inner', 'MI', '{walleye}', 4, 'Michigan DNR boating access site A-09-008, Saginaw River Mouth'),
  ('Quanicassee', 'MI', 'huron', 43.58468, -83.68082, 'saginaw_inner', 'MI', '{walleye}', 5, 'Michigan DNR boating access site A-79-002, Quanicassee River'),
  ('Sebewaing', 'MI', 'huron', 43.73411, -83.45795, 'saginaw_inner', 'MI', '{walleye}', 6, 'Michigan DNR boating access site A-32-010, Sebewaing Municipal River'),
  ('Caseville', 'MI', 'huron', 43.9433, -83.27482, 'saginaw_outer', 'MI', '{walleye}', 7, 'Michigan DNR boating access site A-32-011, Caseville Dock'),
  ('Port Austin', 'MI', 'huron', 44.0482, -82.99473, 'saginaw_outer', 'MI', '{walleye}', 8, 'Michigan DNR boating access site A-32-012, Port Austin'),
  ('Lake Erie Metropark', 'MI', 'erie', 42.07992, -83.19434, 'erie_west', 'MI', '{walleye}', 1, 'Michigan DNR boating access site A-82-010, Lake Erie Metropark'),
  ('Sterling State Park', 'MI', 'erie', 41.91942, -83.33534, 'erie_west', 'MI', '{walleye}', 2, 'Michigan DNR boating access site A-58-008, Bartnik in Sterling State Park'),
  ('Bolles Harbor', 'MI', 'erie', 41.87339, -83.38128, 'erie_west', 'MI', '{walleye}', 3, 'Michigan DNR boating access site A-58-010, Bolles Harbor'),
  ('Luna Pier', 'MI', 'erie', 41.80241, -83.44974, 'erie_west', 'MI', '{walleye}', 4, 'Michigan DNR boating access site A-58-012, City of Luna Pier')
on conflict (name, state) do nothing;

insert into public.stations (source, external_id, name, lake, lat, lon, has_temp_profile, seasonal, meta) values
  ('ndbc', '45165', 'Toledo Water Intake Buoy, Oregon, OH', 'erie', 41.704, -83.264, false, true, '{}'::jsonb),
  ('ndbc', '45200', 'Maumee Bay Buoy', 'erie', 41.724, -83.37, false, true, '{}'::jsonb),
  ('ndbc', '45201', 'Erie Islands Buoy', 'erie', 41.601, -82.781, false, true, '{}'::jsonb),
  ('ndbc', '45202', 'Port Clinton Buoy', 'erie', 41.532, -82.941, false, true, '{}'::jsonb),
  ('ndbc', 'SBIO1', 'South Bass Island, OH', 'erie', 41.629, -82.841, false, false, '{}'::jsonb),
  ('ndbc', 'THLO1', 'Toledo Light No. 2 OH', 'erie', 41.826, -83.194, false, false, '{}'::jsonb),
  ('ndbc', 'THRO1', '9063085 - Toledo, OH', 'erie', 41.694, -83.473, false, false, '{}'::jsonb),
  ('ndbc', 'TWCO1', 'Toledo Crib, OH', 'erie', 41.699, -83.259, false, false, '{}'::jsonb),
  ('ndbc', '45008', 'SOUTH HURON - 43NM East of Oscoda, MI', 'huron', 44.283, -82.416, false, false, '{}'::jsonb),
  ('ndbc', '45163', 'Saginaw Bay Buoy, MI', 'huron', 43.983, -83.6, false, true, '{}'::jsonb),
  ('ndbc', 'GSLM4', 'Gravelly Shoal Light, MI', 'huron', 44.018, -83.537, false, false, '{}'::jsonb),
  ('ndbc', 'HRBM4', '9075014 - Harbor Beach, MI', 'huron', 43.846, -82.643, false, false, '{}'::jsonb),
  ('ndbc', 'KP58', 'Port Hope, MI', 'huron', 44.017, -82.8, false, false, '{}'::jsonb),
  ('ndbc', 'SBLM4', 'Saginaw Bay Light #1, MI', 'huron', 43.81, -83.72, false, false, '{}'::jsonb),
  ('ndbc', 'SPTM4', 'Sturgeon Point Light, MI', 'huron', 44.713, -83.273, false, false, '{}'::jsonb),
  ('ndbc', 'TAWM4', 'Tawas Point, MI', 'huron', 44.254, -83.449, false, false, '{}'::jsonb)
on conflict (source, external_id) do nothing;

-- Each new port to the NDBC stations on its own lake within 75 miles, nearest first (the seed's rule).
insert into public.port_stations (port_id, station_id, distance_mi, rank)
select port_id, station_id, round(mi::numeric, 1), row_number() over (partition by port_id order by mi)
from (
  select p.id as port_id, s.id as station_id,
    3958.8 * 2 * asin(sqrt(power(sin(radians(s.lat - p.lat) / 2), 2) + cos(radians(p.lat)) * cos(radians(s.lat)) * power(sin(radians(s.lon - p.lon) / 2), 2))) as mi
  from public.ports p join public.stations s on s.lake = p.lake and s.source = 'ndbc'
  where p.lake in ('huron', 'erie') and p.coords_source is not null
) d
where mi <= 75
on conflict (port_id, station_id) do nothing;
