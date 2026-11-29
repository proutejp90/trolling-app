-- NOAA's buoy files post hourly and about half an hour late, so at 90 minutes a buoy dropped out
-- for part of every hour. 120 keeps it in between postings. Only the seeded value is changed: a
-- value the owner has since set by hand is left alone.
update public.thresholds set value = '120' where name = 'station_fresh_minutes' and value = '90';
