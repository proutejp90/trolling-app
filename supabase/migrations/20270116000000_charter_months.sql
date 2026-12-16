-- The DNR's charter logs summed by port and month (docs/CHARTER-MONTHS.md). Generated data: the seed replaces
-- every row from seed/charter/charter-months.json. Read only by the server; no client reads it.
create table public.charter_months (
  port_id uuid not null references public.ports (id) on delete cascade,
  year int not null check (year between 1990 and 2100),
  month int not null check (month between 1 and 12),
  -- Angler hours across the port's grids that month.
  angler_hours numeric not null check (angler_hours >= 0),
  -- {"chinook": {"kept": 15, "released": 2}, ...}: fish named only when any were kept or released.
  catch jsonb not null default '{}',
  primary key (port_id, year, month)
);
alter table public.charter_months enable row level security;
