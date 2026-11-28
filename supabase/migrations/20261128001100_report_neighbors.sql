-- Fishing reports in results: a neighbor port's report stands in when a port has none of its own.
insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('report_neighbor_miles', '30', 'mi', true, 'A fishing report from a port within this distance stands in when a port has none of its own.')
on conflict (name) do nothing;
