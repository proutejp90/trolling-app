-- A readable lake map (docs/PORT-MAP-REPORTS.md, 3.3): the break layer shows breaks down to this depth. Deeper is
-- shown with mixed water, in grey: in a mixed lake the only 2 °F step can be hundreds of feet down, which is not a
-- break anyone fishes, and it would stretch the colours.
insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('break_max_ft', '150', 'ft', true, 'The lake map shows a break only down to this depth, in five equal steps. A deeper break is shown as no break, with mixed water.')
on conflict (name) do nothing;
