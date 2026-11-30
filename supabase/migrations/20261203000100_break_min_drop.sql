-- A mixed column has no break (late fall near shore cools half a degree from top to bottom; its steepest step is noise).
insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('break_min_drop_f', '2', 'F', true, 'A break is shown only when the water cools at least this much from the surface to the bottom. Less, and the column is mixed: its steepest step is noise, not a break. Applies to the lake model and a buoy''s string.')
on conflict (name) do nothing;
