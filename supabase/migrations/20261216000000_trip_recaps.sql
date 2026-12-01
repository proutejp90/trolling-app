-- Trip recap (docs/VOICE-AND-RECAP.md, part 2): a short written summary made when a trip ends. The facts are built
-- in code; the model writes words only, and every number in them must be in the facts.
create table public.trip_recaps (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null unique references public.trips (id) on delete cascade,
  -- headline, summary, worked, did_not, against_plan, next_time: as written, or as the angler edited them.
  fields jsonb,
  facts jsonb not null,
  prompt_version text not null,
  model text,
  passed_checks boolean not null,
  problems jsonb not null default '[]',
  edited_by_angler boolean not null default false,
  -- Deleted by the angler: the row stays so the recap is not written again, with no words.
  deleted boolean not null default false,
  vote text check (vote in ('up', 'down')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.trip_recaps for each row execute function public.set_updated_at();
alter table public.trip_recaps enable row level security;
create policy trip_recaps_own on public.trip_recaps for select to authenticated
  using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = (select auth.uid())));
revoke all on public.trip_recaps from anon;

-- The angler's setting: 'off' turns recaps off (no model call is made); null or 'on' leaves them on.
alter table public.angler_choices add column recaps text check (recaps in ('on', 'off'));

insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('recap_min_minutes', '45', 'min', true, 'A setup must run this long with no hit before the trip recap calls it a miss.')
on conflict (name) do nothing;
