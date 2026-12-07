-- Lakes and walleye, step 12 (docs/LAKES-WALLEYE-SPEC.md, 8 and 9): the Ontario line, the links to the agency
-- that sets the limits, and Lake Erie's two seasonal notices. No limit, season or licence rule is stored anywhere.

-- A catch logged across the Ontario line is tagged from its position. Empty means the port's own jurisdiction.
alter table public.passes
  add column if not exists jurisdiction text check (jurisdiction in ('MI', 'WI', 'IL', 'IN', 'OH', 'PA', 'NY', 'ON'));

-- Ontario's pages, as the spec gives them. Zone 19 covers Lake Erie and Lake St. Clair. Lake Huron's zone pages
-- are not confirmed yet, so Lake Huron links to the summary's front page until they are.
insert into public.regulation_links (jurisdiction, lake, species, url, notes) values
  ('ON', 'erie', null, 'https://www.ontario.ca/document/ontario-fishing-regulations-summary/fisheries-management-zone-19',
   'Fisheries Management Zone 19. Licence for non-residents of Canada: https://ontario.ca/page/fishing-licence-non-residents-canada'),
  ('ON', 'st_clair', null, 'https://www.ontario.ca/document/ontario-fishing-regulations-summary/fisheries-management-zone-19',
   'Fisheries Management Zone 19. Licence for non-residents of Canada: https://ontario.ca/page/fishing-licence-non-residents-canada'),
  ('ON', 'huron', null, 'https://www.ontario.ca/document/ontario-fishing-regulations-summary',
   'The summary''s front page: Lake Huron''s zone pages are still to be confirmed. Licence for non-residents of Canada: https://ontario.ca/page/fishing-licence-non-residents-canada')
on conflict (jurisdiction, lake, species) do nothing;

-- Michigan's page is the one the app already links to from its season notes. Lake Michigan's screens are left as
-- they are, so it gets no row. Ohio, Pennsylvania and New York wait for their pages to be confirmed.
insert into public.regulation_links (jurisdiction, lake, species, url, notes) values
  ('MI', 'huron', null, 'https://www.michigan.gov/dnrdigests', 'Michigan DNR digests.'),
  ('MI', 'st_clair', null, 'https://www.michigan.gov/dnrdigests', 'Michigan DNR digests.'),
  ('MI', 'erie', null, 'https://www.michigan.gov/dnrdigests', 'Michigan DNR digests.')
on conflict (jurisdiction, lake, species) do nothing;

-- Status line and link only. Seasons are month-day, both ends included.
insert into public.lake_notices (lake, basin, kind, season_start, season_end, url) values
  ('erie', 'erie_west', 'algae', '07-01', '10-31', 'https://coastalscience.noaa.gov/science-areas/habs/hab-forecasts/lake-erie/'),
  ('erie', 'erie_central', 'low_oxygen', '06-01', '10-31', 'https://coastalscience.noaa.gov/forecasting-and-modeling/lake-erie-hypoxia-forecast')
on conflict (lake, basin, kind) do nothing;
