-- The lake model job can run late or miss a turn, and one missed run used to cost the app its model: the limit was 12 hours
-- and runs were landing about 10 hours apart. An older run still holds a forecast for the current hour, and the screen says
-- how old the run is. Only the seeded value is raised: a value the owner has set is left alone.
update public.thresholds
set value = '24', note = 'The lake model is skipped when its latest run is older than this. A day, because the job that reads it can run late or miss a turn, and an older run still holds a forecast for the hour.'
where name = 'model_max_age_h' and value = '12';
