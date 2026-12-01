-- Voice logging (docs/VOICE-AND-RECAP.md, part 1).
--
-- What was said is kept as text, with what it was understood as and the entries it made. Audio is never stored.
create table public.voice_entries (
  id uuid primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  spoken_at timestamptz not null,
  text text not null check (char_length(text) between 1 and 1000),
  parsed jsonb,
  parser text not null check (parser in ('device', 'model')),
  -- undone: taken back with Undo; the text stays, with no entries.
  status text not null check (status in ('saved', 'needs_fix', 'pending_parse', 'kept_as_note', 'undone')),
  entry_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.voice_entries for each row execute function public.set_updated_at();
create index voice_entries_trip on public.voice_entries (trip_id);
alter table public.voice_entries enable row level security;
-- Through the API an angler reads only the entries of their own trips; the server writes them for the signed-in angler.
create policy voice_entries_own on public.voice_entries for select to authenticated
  using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = (select auth.uid())));
revoke all on public.voice_entries from anon;

-- How each entry was made, a fish's weight when it was said, and a rig's setting ("150 back", "a 3 setting").
alter table public.passes
  add column entered_by text not null default 'tap' check (entered_by in ('tap', 'voice')),
  add column weight_lb numeric(4, 1) check (weight_lb > 0 and weight_lb <= 80),
  add column rig_setting jsonb check (rig_setting is null or (jsonb_typeof(rig_setting) = 'object' and octet_length(rig_setting::text) <= 400));
alter table public.probe_readings
  add column entered_by text not null default 'tap' check (entered_by in ('tap', 'voice'));

-- "Speed at the ball is 2.4" is a reading on its own: a probe reading may now be a speed alone.
alter table public.probe_readings drop constraint probe_readings_check;
alter table public.probe_readings add constraint probe_readings_check check (profile is not null or break_depth_ft is not null or speed_at_ball_mph is not null);

-- Model calls for sentences the phone could not place: one row a call, counted against the cap a trip.
create table public.voice_model_calls (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  called_at timestamptz not null default now()
);
create index voice_model_calls_trip on public.voice_model_calls (trip_id);
alter table public.voice_model_calls enable row level security;
revoke all on public.voice_model_calls from anon, authenticated;

insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('voice_model_calls_per_trip', '60', 'calls', true, 'The most sentences a trip may send to the model to be understood. Past it, a sentence the phone cannot place is kept as a note.')
on conflict (name) do nothing;
