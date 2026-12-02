-- First-time setup and My boat (docs/SETUP-FLOW-SPEC.md, Data model).
--
-- profiles: what the angler set up once (default port, preferred targets, people fishing, how setup went).
-- boat_setups: named lists of rods ("Full spread", "Solo, 4 rods"); the first saved is the default.
-- boat_rods: one row per list row: a rod type, its details and a count. Unused details are null.
-- A trip records the setup it used.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  default_port_id uuid references public.ports (id) on delete set null,
  preferred_targets text[] not null default '{}' check (preferred_targets <@ array['salmon', 'steelhead', 'brown_trout', 'lake_trout']::text[]),
  people_fishing integer check (people_fishing between 1 and 6),
  setup_completed_at timestamptz,
  setup_skipped_steps integer[] not null default '{}' check (setup_skipped_steps <@ array[1, 2, 3, 4]),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.profiles for each row execute function public.set_updated_at();

-- The home port was already kept on angler_choices (docs/PORT-MAP-REPORTS.md, 2.1). It is carried over here, and
-- the server writes both together from now on.
insert into public.profiles (user_id, default_port_id)
select c.user_id, p.id from public.angler_choices c join public.ports p on p.name = c.home_port
where c.home_port is not null
on conflict (user_id) do nothing;

create table public.boat_setups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  is_default boolean not null default false,
  people_fishing integer check (people_fishing between 1 and 6),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.boat_setups for each row execute function public.set_updated_at();
create index boat_setups_user on public.boat_setups (user_id);
-- One default an angler.
create unique index boat_setups_one_default on public.boat_setups (user_id) where is_default;

create table public.boat_rods (
  id uuid primary key default gen_random_uuid(),
  setup_id uuid not null references public.boat_setups (id) on delete cascade,
  rod_type text not null check (rod_type in ('downrigger', 'diver', 'slide_diver', 'lead_core', 'copper', 'swr', 'torpedo', 'flat_line')),
  count integer not null check (count between 1 and 12),
  line_type text check (line_type in ('wire', 'braid')),
  diver_size text check (diver_size in ('standard', 'magnum')),
  diver_position text check (diver_position in ('low', 'high')),
  lead_ft numeric check (lead_ft between 0 and 200),
  leadcore_colors integer check (leadcore_colors in (2, 3, 5, 7, 10)),
  copper_ft integer check (copper_ft in (100, 150, 200, 250, 300, 400, 450)),
  on_board boolean,
  runs_sliders boolean,
  has_probe boolean,
  weight_oz numeric check (weight_oz between 0 and 64),
  line_out_ft numeric check (line_out_ft between 0 and 1000),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index boat_rods_setup on public.boat_rods (setup_id, position);

alter table public.trips add column setup_id uuid references public.boat_setups (id) on delete set null;

-- Row-level security: the angler's own rows only, as with the log. The server's connection writes them for the
-- signed-in angler and names the angler's id in every statement.
alter table public.profiles enable row level security;
create policy own_rows on public.profiles for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter table public.boat_setups enable row level security;
create policy own_rows on public.boat_setups for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter table public.boat_rods enable row level security;
create policy own_rows on public.boat_rods for all to authenticated
  using (exists (select 1 from public.boat_setups s where s.id = setup_id and s.user_id = (select auth.uid())))
  with check (exists (select 1 from public.boat_setups s where s.id = setup_id and s.user_id = (select auth.uid())));
revoke all on public.profiles, public.boat_setups, public.boat_rods from anon;

-- How deep a length of line runs, for building the spread from the angler's rods. Rules of thumb at trolling speed,
-- for the owner to confirm or change.
insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('leadcore_ft_per_color', '5', 'ft', true, 'How deep each color of lead core takes the lure, at trolling speed. A 10-color full core runs at about 10 times this.'),
  ('copper_ft_per_100ft', '20', 'ft', true, 'How deep each 100 ft of copper takes the lure, at trolling speed.'),
  ('flat_line_depth_ft', '5', 'ft', true, 'Where a flat line runs.'),
  ('downrigger_max_ft', '150', 'ft', true, 'The deepest a downrigger is set when building the spread.'),
  ('diver_max_ft', '80', 'ft', true, 'The deepest a standard diver is set when building the spread.'),
  ('diver_magnum_extra_ft', '20', 'ft', true, 'How much deeper a magnum diver reaches than a standard one.'),
  ('torpedo_max_ft', '50', 'ft', true, 'The deepest a torpedo or weighted braid rod is set when building the spread, until the owner supplies its defaults.'),
  ('rod_limit_per_angler', '3', 'rods', true, 'The rod limit per angler shown beside people fishing. Michigan''s Great Lakes waters allow 3 lines per angler; every port in the list is in Michigan.')
on conflict (name) do nothing;
