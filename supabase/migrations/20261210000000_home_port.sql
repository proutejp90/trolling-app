-- The angler's home port (docs/PORT-MAP-REPORTS.md, 2.1): set from a port page or the lake map, kept on the
-- phone, and here once signed in. A port's name, as Home and the summaries use it; null when none is set.
alter table public.angler_choices add column home_port text check (home_port is null or char_length(home_port) between 1 and 80);
