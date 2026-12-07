-- Threshold scopes (docs/LAKES-WALLEYE-SPEC.md, section 8, build step 2).
-- A threshold keeps one default row in public.thresholds, read by name as before. A value for one lake, basin or
-- species sits here; the lookup goes basin, then lake, then the default. No row is seeded: every port reads the defaults.
alter table public.thresholds drop column if exists species, drop column if exists lake, drop column if exists basin;

create table if not exists public.threshold_scopes (
  id uuid primary key default gen_random_uuid(),
  name text not null references public.thresholds (name) on update cascade on delete cascade,
  species text,
  lake text references public.lakes (id),
  basin text check (basin in ('saginaw_inner', 'saginaw_outer', 'huron_main', 'erie_west', 'erie_central', 'erie_east')),
  value jsonb,
  note text not null default '',
  is_owner_estimate boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (species is not null or lake is not null or basin is not null)
);
create unique index if not exists threshold_scopes_one on public.threshold_scopes (name, coalesce(species, ''), coalesce(lake, ''), coalesce(basin, ''));
alter table public.threshold_scopes enable row level security;
drop policy if exists public_read on public.threshold_scopes;
create policy public_read on public.threshold_scopes for select to anon, authenticated using (true);
