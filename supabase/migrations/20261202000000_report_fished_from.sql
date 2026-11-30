-- Reports through the year (docs/YEAR-ROUND.md): a report line says where the fish were caught.
-- Until now only boat fishing on the lake was kept. Pier and harbor lines are kept too, for the cold season.
-- A river or an inland ice-fishing line is never stored, so there is no value for one.
alter table public.report_rows
  add column if not exists fished_from text not null default 'boat' check (fished_from in ('boat', 'pier', 'harbor'));

-- The view lists its columns when it is made, so it is made again to carry the new one.
drop view if exists public.usable_report_rows;
create view public.usable_report_rows with (security_invoker = true) as
  select rr.*, r.report_date, r.source_url
  from public.report_rows rr
  join public.reports r on r.id = rr.report_id
  where rr.review_status = 'approved'
     or (rr.review_status = 'auto' and rr.passed_validation);
