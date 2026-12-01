-- The lake model's surface temperature over Lake Michigan, averaged into small cells (docs/PORT-MAP-REPORTS.md, 3.1).
-- The lake model job posts one grid a run, for the run's own hour; the lake map fills the water from the newest.
create table public.lake_surface (
  id uuid primary key default gen_random_uuid(),
  run_at timestamptz not null,
  valid_at timestamptz not null unique,
  cell_deg numeric(4, 3) not null check (cell_deg > 0 and cell_deg <= 0.5),
  -- [[lat, lon, temp_c], ...]: each cell's centre and its average surface temperature, as the model gave it.
  cells jsonb not null check (jsonb_typeof(cells) = 'array'),
  created_at timestamptz not null default now()
);
alter table public.lake_surface enable row level security;
create policy lake_surface_read on public.lake_surface for select using (true);
