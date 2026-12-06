-- A boat runs as many rods as it has: a row's count is no longer held to 12 (DECISIONS.md, "Rods are not capped").
-- 99 is only a guard against a mistyped or made-up number, the same one the server checks (MAX_RODS).
alter table public.boat_rods drop constraint if exists boat_rods_count_check;
alter table public.boat_rods add constraint boat_rods_count_check check (count between 1 and 99);
