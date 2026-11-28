-- Phase 5, part 1: the log API.
-- The spec lists four outcomes for a pass. The first schema had three: a fish that hit and got
-- off had nowhere to go. A lost fish is still a hit, so the personal results count it as one.
alter table public.passes drop constraint if exists passes_outcome_check;
alter table public.passes add constraint passes_outcome_check check (outcome in ('no_hit', 'hit', 'landed', 'lost'));

drop view if exists public.personal_results;
drop materialized view if exists private.personal_results;
create materialized view private.personal_results as
  select
    t.user_id,
    t.port_id,
    extract(month from p.started_at at time zone 'America/Detroit')::int as month,
    (floor(p.lure_depth_ft / 10) * 10)::int as depth_band, -- lower edge of a 10 ft band
    p.lure_type,
    p.lure_id,
    p.finish_id,
    (floor(p.speed_mph / 0.2) * 0.2)::numeric(3, 1) as speed_band, -- lower edge of a 0.2 mph band
    count(*)::int as passes,
    (count(*) filter (where p.outcome in ('hit', 'landed', 'lost')))::int as hits,
    (sum(extract(epoch from (p.ended_at - p.started_at))) / 3600.0)::numeric(8, 2) as hours
  from public.passes p
  join public.trips t on t.id = p.trip_id
  group by 1, 2, 3, 4, 5, 6, 7, 8;
create index personal_results_user on private.personal_results (user_id, port_id, month);

create view public.personal_results as
  select * from private.personal_results where user_id = (select auth.uid());
revoke all on public.personal_results from anon;
grant select on public.personal_results to authenticated;
