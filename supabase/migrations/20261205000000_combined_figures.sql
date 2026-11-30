-- Accounts and privacy, part two: combined figures (docs/ACCOUNTS-PRIVACY.md).
--
-- Both tables are rebuilt from scratch each night from the logs of anglers who said yes to
-- improving the app. Neither has a column naming an angler: a withdrawal or a deletion carries
-- through at the next rebuild with no special handling.

insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('min_anglers_stat', '5', 'anglers', true, 'Anglers a combined figure needs before it is stored or used.'),
  ('max_angler_share', '0.4', 'share', true, 'The most of a combined figure''s passes one angler may supply. More, and the figure is not stored.')
on conflict (name) do nothing;

-- A combined hit rate: hits over all passes, the ones with no fish counted too. A dimension reads
-- 'any' when the figure is not split by it, so a broad figure and a narrow one can sit side by side.
create table public.catalog_stats (
  id uuid primary key default gen_random_uuid(),
  pattern_id uuid not null references public.patterns (id) on delete cascade,
  lure_type text not null check (lure_type in ('spoon', 'flasher_fly', 'meat_rig', 'plug')),
  -- The month of the year, 1 to 12, or 'any'.
  period text not null,
  -- The lower edge of a 20 ft band of lure depth, or 'any'.
  depth_band text not null,
  light text not null check (light in ('bright', 'overcast', 'low_light', 'any')),
  clarity text not null check (clarity in ('clear', 'stained', 'murky', 'any')),
  -- The lower edge of a 5 °F band of temperature at the lure, or 'any'.
  temp_band text not null,
  passes int not null check (passes > 0),
  hits int not null check (hits >= 0 and hits <= passes),
  anglers int not null check (anglers > 0),
  built_at timestamptz not null,
  unique (pattern_id, lure_type, period, depth_band, light, clarity, temp_band)
);
create index catalog_stats_lookup on public.catalog_stats (lure_type, period, depth_band);

-- Where the combined results disagree with a rule. For the owner only. No rule changes itself.
create table public.rule_audit (
  id uuid primary key default gen_random_uuid(),
  rule_code text not null,
  conditions jsonb not null,
  expected text not null,
  observed text not null,
  passes int not null check (passes > 0),
  anglers int not null check (anglers > 0),
  built_at timestamptz not null
);
create index rule_audit_rule on public.rule_audit (rule_code);

alter table public.catalog_stats enable row level security;
alter table public.rule_audit enable row level security;
create policy rule_audit_admin_read on public.rule_audit for select to authenticated using ((select public.is_admin()));
revoke all on public.catalog_stats, public.rule_audit from anon;

-- The nightly rebuild replaces each table whole, inside one call, so a reader sees the old
-- figures or the new and never a mix. Only the server calls these.
create or replace function public.replace_catalog_stats(rows jsonb, built timestamptz) returns int
language plpgsql set search_path = '' as $$
declare n int;
begin
  delete from public.catalog_stats;
  insert into public.catalog_stats (pattern_id, lure_type, period, depth_band, light, clarity, temp_band, passes, hits, anglers, built_at)
  select s.pattern_id, s.lure_type, s.period, s.depth_band, s.light, s.clarity, s.temp_band, s.passes, s.hits, s.anglers, built
  from jsonb_to_recordset(rows) as s(pattern_id uuid, lure_type text, period text, depth_band text, light text, clarity text, temp_band text, passes int, hits int, anglers int)
  where exists (select 1 from public.patterns p where p.id = s.pattern_id);
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.replace_rule_audit(rows jsonb, built timestamptz) returns int
language plpgsql set search_path = '' as $$
declare n int;
begin
  delete from public.rule_audit;
  insert into public.rule_audit (rule_code, conditions, expected, observed, passes, anglers, built_at)
  select s.rule_code, s.conditions, s.expected, s.observed, s.passes, s.anglers, built
  from jsonb_to_recordset(rows) as s(rule_code text, conditions jsonb, expected text, observed text, passes int, anglers int);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.replace_catalog_stats(jsonb, timestamptz), public.replace_rule_audit(jsonb, timestamptz) from public, anon, authenticated;
