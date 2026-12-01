-- Shared catch reports (docs/BUILD-SPEC.md, "Shared catch reports"; docs/PORT-MAP-REPORTS.md, 5).
--
-- An angler who turns sharing on shares each fish they log from then on, in coarse terms only: the port and zone,
-- the date and a time window, the species, a 20 ft depth band, the lure type, pattern and colorway, and a 0.2 mph
-- speed band. Never a position, an exact time or depth, a name, notes or probe readings.

-- The angler's side: a random key that only this table holds, and when sharing was last turned on. A shared row
-- carries a hash of the key, never the user id, so the shares can be counted by angler and deleted by their owner,
-- but a row alone says nothing about who wrote it.
alter table public.angler_choices
  add column share_key uuid not null default gen_random_uuid(),
  add column shared_since timestamptz;

create table public.shared_catches (
  id uuid primary key default gen_random_uuid(),
  port_id uuid not null references public.ports (id) on delete cascade,
  zone text check (zone in ('near', 'mid', 'offshore')),
  catch_date date not null,
  time_window text not null check (time_window in ('early', 'morning', 'midday', 'afternoon', 'evening')),
  species text,
  depth_band int check (depth_band >= 0 and depth_band % 20 = 0),
  lure_type text not null,
  pattern_id uuid references public.patterns (id) on delete set null,
  colorway_id uuid references public.colorways (id) on delete set null,
  speed_band numeric(3, 1),
  -- sha256 of the angler's share_key: counts distinct anglers without naming one.
  reporter_hash text not null,
  -- sha256 of the share_key and the pass: one share per logged fish, found again when the pass changes or goes.
  source_key text not null unique,
  visible_at timestamptz not null,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.shared_catches for each row execute function public.set_updated_at();
create index shared_catches_port_date on public.shared_catches (port_id, catch_date);
create index shared_catches_reporter on public.shared_catches (reporter_hash);

-- No client reads a single row, or any row: row-level security is on with no policy, and the client roles hold no
-- grant. Only the server, which totals them behind the privacy floors below, reads this table.
alter table public.shared_catches enable row level security;
revoke all on public.shared_catches from anon, authenticated;

insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('min_reporters', '5', 'anglers', false, 'A port shows anglers'' catches only once this many different anglers shared there in report_window_days.'),
  ('report_window_days', '7', 'days', false, 'The days of shared catches a port''s report covers.'),
  ('share_delay_hours', '24', 'h', false, 'A shared catch shows this long after it was caught, so nobody gives away a live bite.'),
  ('max_shares_per_day', '30', 'catches', false, 'The most catches one angler can share in a day.')
on conflict (name) do nothing;
