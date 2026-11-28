-- Time of day from the device (build spec, third version): where each named window starts and ends.
insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('first_light_end_h', '1.5', 'h', true, 'First light ends this long after sunrise, and morning begins.'),
  ('midday_start_h', '4', 'h', true, 'Midday begins this long after sunrise.'),
  ('evening_start_h', '2.5', 'h', true, 'Evening begins this long before sunset.'),
  ('clock_max_skew_minutes', '10', 'min', false, 'A phone clock further than this from the server''s is not believed.')
on conflict (name) do nothing;
