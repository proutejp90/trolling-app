-- The top bar judged the lake model by the buoys' 6 hours, so a model on time read Stale most of the day (DECISIONS, Dec 2026).
insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('model_stale_hours', '12', 'h', false, 'The top bar calls the lake model stale past this. A run is about 3.5 h old when it lands and the next lands 6 h later, so a model on time is up to about 9.5 h old; 12 h means a run was missed.')
on conflict (name) do nothing;
