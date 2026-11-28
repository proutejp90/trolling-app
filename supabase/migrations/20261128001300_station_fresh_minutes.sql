-- Station discovery (build spec, third version). A station is read only while it is reporting.
insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('station_fresh_minutes', '90', 'min', false, 'A station counts as reporting when its newest reading is younger than this. Older readings are not used.')
on conflict (name) do nothing;
