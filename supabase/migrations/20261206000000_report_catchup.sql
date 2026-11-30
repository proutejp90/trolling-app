-- The report reader looked back only four weeks, so a reader first run late in the season, or a
-- run that failed, left reports unread for good. It now looks back over the season so far.
insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('report_catchup_days', '120', 'd', false, 'How far back the report reader looks for a report it has not stored, so a missed run or a late first run catches up. Older reports are still read only when named.')
on conflict (name) do nothing;
