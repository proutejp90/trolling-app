-- Walleye rod types (docs/LAKES-WALLEYE-SPEC.md, section 6, build step 5). boat_setups.target and boat_rods.behind_board
-- and side came with the data model (step 1); this lets a rod row be one of the three walleye types.
alter table public.boat_rods drop constraint if exists boat_rods_rod_type_check;
alter table public.boat_rods add constraint boat_rods_rod_type_check
  check (rod_type in ('downrigger', 'diver', 'slide_diver', 'lead_core', 'copper', 'swr', 'torpedo', 'flat_line', 'inline_board', 'mast_board', 'bottom_bouncer'));
