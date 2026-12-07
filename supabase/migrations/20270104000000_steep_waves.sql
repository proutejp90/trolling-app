-- Short, steep waves are described, not rated (docs/LAKES-WALLEYE-SPEC.md, section 8; DECISIONS.md, "Steep waves are described").
-- The height a steep wave is named from: 2 ft by default, 1.5 ft on Erie's Western Basin, Lake St. Clair and Saginaw Bay.
insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('steep_wave_min_ft', '2', 'ft', true, 'A short, steep wave (height in feet over half its period in seconds) is described on the forecast from this height up. Lower on shallow water: see threshold_scopes. It names the wave and rates nothing.')
on conflict (name) do nothing;

insert into public.threshold_scopes (name, lake, basin, value, note) values
  ('steep_wave_min_ft', 'erie', 'erie_west', '1.5', 'Shallow water: the spec''s starting value, for the captains to confirm.'),
  ('steep_wave_min_ft', 'st_clair', null, '1.5', 'Shallow water: the spec''s starting value, for the captains to confirm.'),
  ('steep_wave_min_ft', 'huron', 'saginaw_inner', '1.5', 'Shallow water: the spec''s starting value, for the captains to confirm.'),
  ('steep_wave_min_ft', 'huron', 'saginaw_outer', '1.5', 'Shallow water: the spec''s starting value, for the captains to confirm.')
on conflict do nothing;
