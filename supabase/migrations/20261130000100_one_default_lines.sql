-- The default number of lines was stored twice: default_lines, which the engine reads, and
-- lines_default, which only labelled the value on screen. Editing one in admin would have left
-- the other behind. default_lines is the one kept. If the owner had changed lines_default by
-- hand and not default_lines, that choice is carried over first.
update public.thresholds d set value = l.value
  from public.thresholds l
  where d.name = 'default_lines' and l.name = 'lines_default' and l.value is distinct from '4'::jsonb and d.value = '4'::jsonb;
delete from public.thresholds where name = 'lines_default';
