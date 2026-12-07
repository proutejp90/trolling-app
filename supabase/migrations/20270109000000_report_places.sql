-- The Michigan DNR weekly report often covers several ports in one paragraph: "Lake Erie" for all of Michigan's Lake Erie
-- water, "Eastern Saginaw Bay" for Quanicassee, Sebewaing and Caseville (docs/LAKES-WALLEYE-SPEC.md, section 4, build step 9).
-- A port lists the report's place names that cover it, beyond a paragraph under its own name. The names are the DNR's own,
-- counted across the 52 reports from September 2025 to November 2026 (docs/W1-PORTS.md).
alter table public.ports
  add column if not exists report_places text[] not null default '{}';

update public.ports set report_places = '{Tawas/Au Gres}' where name = 'Standish' and lake = 'huron';
update public.ports set report_places = '{Lower Saginaw Bay}' where name = 'Bay City' and lake = 'huron';
update public.ports set report_places = '{Eastern Saginaw Bay}' where name in ('Quanicassee', 'Sebewaing', 'Caseville') and lake = 'huron';
update public.ports set report_places = '{Lake Erie}' where lake = 'erie' and state = 'MI';
