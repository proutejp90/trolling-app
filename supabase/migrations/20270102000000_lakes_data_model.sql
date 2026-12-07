-- More than one lake (docs/LAKES-WALLEYE-SPEC.md, sections 14 and 16 step 1). Schema only: nothing here changes what
-- a Lake Michigan angler sees. Every new column is empty or holds today's value for the rows that exist.

-- The lakes. A lake's bounds are shared by the map and the lake model job. A lake shows when active; one that is
-- active and admin_only shows to admin accounts alone, for testing.
create table if not exists public.lakes (
  id text primary key check (id ~ '^[a-z_]+$'),
  name text not null unique,
  active boolean not null default false,
  admin_only boolean not null default false,
  sort integer not null default 0,
  lat_min double precision not null, lat_max double precision not null,
  lon_min double precision not null, lon_max double precision not null,
  -- NOAA's model for this lake as the job names it, or null when there is none.
  model_source text check (model_source in ('lmhofs', 'leofs', 'hecwfs')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (lat_min < lat_max and lon_min < lon_max)
);
insert into public.lakes (id, name, active, sort, lat_min, lat_max, lon_min, lon_max, model_source) values
  ('michigan', 'Lake Michigan', true, 1, 41.5, 46.2, -88.2, -84.75, 'lmhofs'),
  ('huron', 'Lake Huron', false, 2, 43.0, 46.4, -84.75, -79.6, 'lmhofs'),
  -- hecwfs if NOAA's bucket has it (step 10 checks); until then the lake has no model.
  ('st_clair', 'Lake St. Clair', false, 3, 42.25, 42.75, -83.0, -82.35, null),
  ('erie', 'Lake Erie', false, 4, 41.3, 43.0, -83.6, -78.8, 'leofs')
on conflict (id) do nothing;
alter table public.lakes enable row level security;
drop policy if exists lakes_read on public.lakes;
create policy lakes_read on public.lakes for select to anon, authenticated using (active and not admin_only);

-- Ports. The port decides the lake, the basin, whose rules apply and what is fished for.
alter table public.ports
  add column if not exists basin text check (basin in ('saginaw_inner', 'saginaw_outer', 'huron_main', 'erie_west', 'erie_central', 'erie_east')),
  add column if not exists jurisdiction text check (jurisdiction in ('MI', 'WI', 'IL', 'IN', 'OH', 'PA', 'NY', 'ON')),
  add column if not exists target_species text[] not null default array['chinook', 'brown_trout', 'lake_trout']
    check (cardinality(target_species) >= 1 and target_species <@ array['chinook', 'brown_trout', 'lake_trout', 'walleye']),
  add column if not exists sort_north_south integer,
  add column if not exists marine_zone text;
alter table public.ports alter column shore drop not null;
update public.ports set jurisdiction = state where jurisdiction is null and state in ('MI', 'WI', 'IL', 'IN', 'OH', 'PA', 'NY', 'ON');
alter table public.ports drop constraint if exists ports_lake_fkey;
alter table public.ports add constraint ports_lake_fkey foreign key (lake) references public.lakes (id);
alter table public.stations drop constraint if exists stations_lake_fkey;
alter table public.stations add constraint stations_lake_fkey foreign key (lake) references public.lakes (id);

-- The profile. The home port is default_port_id, which is already here; this adds the port last used on each lake,
-- as { "<lake id>": "<port id>" }.
alter table public.profiles
  add column if not exists last_port_by_lake jsonb not null default '{}'::jsonb check (jsonb_typeof(last_port_by_lake) = 'object' and octet_length(last_port_by_lake::text) <= 600);

-- Boat setups: one default for each target.
alter table public.boat_setups
  add column if not exists target text not null default 'salmon_trout' check (target in ('salmon_trout', 'walleye'));
drop index if exists public.boat_setups_one_default;
create unique index boat_setups_one_default on public.boat_setups (user_id, target) where is_default;
alter table public.boat_rods
  add column if not exists behind_board text check (behind_board in ('flat', 'snap_weight', 'diving_weight', 'jet_diver', 'leadcore_segment')),
  add column if not exists side text check (side in ('port', 'starboard', 'either'));

-- How a lure got to depth, on a pass. A recommendation carries the same record inside engine_output.
alter table public.passes
  add column if not exists delivery_method text check (delivery_method in ('flat_line', 'snap_weight', 'inline_weight', 'bottom_bouncer', 'lead_core', 'mini_diver', 'downrigger')),
  add column if not exists lead_ft numeric(5, 1) check (lead_ft between 0 and 1000),
  add column if not exists weight_oz numeric(4, 1) check (weight_oz between 0 and 64),
  add column if not exists leadcore_colors numeric(3, 1) check (leadcore_colors between 0 and 10),
  add column if not exists diver_model text check (char_length(diver_model) between 1 and 60),
  add column if not exists diver_setting numeric(3, 1) check (diver_setting between 0 and 10),
  add column if not exists board text check (board in ('none', 'inline', 'mast')),
  add column if not exists board_position text check (board_position in ('outside', 'middle', 'inside'));
alter table public.passes drop constraint if exists passes_lure_type_check;
alter table public.passes add constraint passes_lure_type_check check (lure_type in ('spoon', 'flasher_fly', 'meat_rig', 'plug', 'crankbait', 'crawler_harness'));

-- Measured and published dive depths (section 7). An angler's rows are theirs; a maker's figure has no angler and
-- must say where it was printed. Nothing is ever copied from Precision Trolling.
create table if not exists public.dive_observations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  lure_model_id uuid references public.models (id) on delete set null,
  device_id text check (char_length(device_id) between 1 and 60),
  line_type text check (char_length(line_type) between 1 and 40),
  line_test_lb numeric(4, 1) check (line_test_lb between 1 and 200),
  feet_out numeric(5, 1) not null check (feet_out between 0 and 1000),
  speed_mph numeric(3, 1) check (speed_mph between 0 and 10),
  depth_ft numeric(5, 1) not null check (depth_ft between 0 and 400),
  method text not null check (method in ('ticked_bottom', 'typed', 'maker')),
  source_url text check (source_url like 'https://%'),
  source_note text,
  created_at timestamptz not null default now(),
  check ((method = 'maker') = (user_id is null)),
  check (method <> 'maker' or source_url is not null)
);
create index if not exists dive_observations_user on public.dive_observations (user_id);
create index if not exists dive_observations_lure on public.dive_observations (lure_model_id, feet_out);
alter table public.dive_observations enable row level security;
drop policy if exists own_rows on public.dive_observations;
create policy own_rows on public.dive_observations for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and method <> 'maker');
revoke all on public.dive_observations from anon;

-- Thresholds can be scoped. No row is scoped yet, and the lookup still goes by name; step 2 adds the scoped lookup.
alter table public.thresholds
  add column if not exists species text,
  add column if not exists lake text references public.lakes (id),
  add column if not exists basin text check (basin in ('saginaw_inner', 'saginaw_outer', 'huron_main', 'erie_west', 'erie_central', 'erie_east'));
insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('border_notice_miles', '2', 'mi', true, 'With location on, the trip shows one notice when the boat is within this distance of the Ontario line or a state line.'),
  ('clarity_port_miles', '5', 'mi', true, 'The satellite clarity index is sampled within this distance of a port.'),
  ('clarity_max_age_days', '5', 'days', true, 'A satellite clarity reading older than this is not shown.')
on conflict (name) do nothing;

-- Links to the agency that sets the limits. Limits themselves are never stored.
create table if not exists public.regulation_links (
  id uuid primary key default gen_random_uuid(),
  jurisdiction text not null check (jurisdiction in ('MI', 'WI', 'IL', 'IN', 'OH', 'PA', 'NY', 'ON')),
  lake text not null references public.lakes (id),
  species text,
  url text not null check (url like 'https://%'),
  notes text not null default '',
  checked_at timestamptz,
  unique nulls not distinct (jurisdiction, lake, species)
);
alter table public.regulation_links enable row level security;
drop policy if exists regulation_links_read on public.regulation_links;
create policy regulation_links_read on public.regulation_links for select to anon, authenticated using (true);

-- Seasonal status lines with a link, such as Lake Erie's algae and low-oxygen forecasts. Seasons are month-day.
create table if not exists public.lake_notices (
  id uuid primary key default gen_random_uuid(),
  lake text not null references public.lakes (id),
  basin text check (basin in ('saginaw_inner', 'saginaw_outer', 'huron_main', 'erie_west', 'erie_central', 'erie_east')),
  kind text not null check (kind in ('algae', 'low_oxygen')),
  season_start text not null check (season_start ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  season_end text not null check (season_end ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  url text not null check (url like 'https://%'),
  active boolean not null default true,
  unique nulls not distinct (lake, basin, kind)
);
alter table public.lake_notices enable row level security;
drop policy if exists lake_notices_read on public.lake_notices;
create policy lake_notices_read on public.lake_notices for select to anon, authenticated using (active);

-- The catalog: crankbaits and crawler harnesses, with the fields only they have. A walleye-size spoon is a size
-- label on model_sizes, like any other tier.
alter table public.models drop constraint if exists models_lure_type_check;
alter table public.models add constraint models_lure_type_check check (lure_type in ('spoon', 'plug', 'attractor', 'fly', 'meat_rig', 'crankbait', 'crawler_harness'));
alter table public.models
  add column if not exists lip text check (lip in ('shallow', 'deep')),
  add column if not exists max_dive_ft numeric(4, 1) check (max_dive_ft between 0 and 100),
  add column if not exists blade_style text check (blade_style in ('colorado', 'indiana', 'willow', 'smile')),
  add column if not exists blade_size text check (char_length(blade_size) between 1 and 20),
  add column if not exists hooks integer check (hooks in (2, 3)),
  add column if not exists bait text check (bait in ('crawler', 'artificial'));

-- What a walleye report says about how the fish were caught.
alter table public.report_rows
  add column if not exists presentation text check (presentation in ('crankbait', 'harness', 'spoon')),
  add column if not exists lead_ft numeric(5, 1) check (lead_ft between 0 and 1000),
  add column if not exists weight text check (char_length(weight) between 1 and 40);
