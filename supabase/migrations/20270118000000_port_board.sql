-- The port board, phase A (docs/PORT-BOARD.md): an angler's biggest fish, sent with a photo for the owner to review.
-- Nothing here is public yet. Additive only.
--
-- A board entry is named and tied to one angler and one logged fish, so it is a table of its own: shared_catches
-- stays anonymous (no user id, a hashed reporter) and keeps its meaning (DECISIONS, Port board).

-- The name an angler shows on boards: a first name, a boat name or a handle. Copied onto each entry when it is sent.
alter table public.profiles add column if not exists board_name text check (board_name is null or char_length(btrim(board_name)) between 2 and 24);

create table public.board_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pass_id uuid not null unique references public.passes (id) on delete cascade,
  port_id uuid not null references public.ports (id),
  species text not null check (species in ('chinook', 'coho', 'lake_trout', 'steelhead', 'brown_trout')),
  season int not null check (season between 2020 and 2100),
  caught_on date not null,
  weight_lb numeric(4, 1) not null check (weight_lb >= 1.0),
  length_in numeric(4, 1) check (length_in is null or length_in between 5 and 70),
  released boolean not null default false,
  board_name text not null check (char_length(board_name) between 2 and 24),
  -- Paths in the private board-photos bucket. The scale photo is never shown to other anglers.
  fish_photo_path text not null,
  scale_photo_path text,
  -- When the phone says the photo was taken. Private: used once, for the date_mismatch flag.
  photo_taken_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'removed')),
  weighed boolean not null default false,
  flags text[] not null default '{}' check (flags <@ array['heavy', 'date_mismatch', 'precheck_species', 'precheck_weight', 'reported']::text[]),
  reject_reason text check (reject_reason is null or reject_reason in ('photo_unclear', 'not_fish_photo', 'wrong_species', 'weight', 'board_name', 'people', 'other')),
  precheck jsonb,
  consent_at timestamptz not null,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'rejected' or reject_reason is not null),
  check (not weighed or status = 'approved')
);
create trigger set_updated_at before update on public.board_entries for each row execute function public.set_updated_at();
create index board_entries_board on public.board_entries (port_id, species, season, weight_lb desc) where status = 'approved';
create index board_entries_mine on public.board_entries (user_id, created_at desc);
create index board_entries_queue on public.board_entries (status, created_at) where status = 'pending';

-- One press of a review key, so Z can put the entry back as it was.
create table public.board_review_log (
  id bigint generated always as identity primary key,
  entry_id uuid not null references public.board_entries (id) on delete cascade,
  admin_id uuid references auth.users (id) on delete set null,
  action text not null check (action in ('approve', 'weighed', 'reject')),
  before jsonb not null,
  created_at timestamptz not null default now()
);
create index board_review_log_admin on public.board_review_log (admin_id, id desc);

-- Every write goes through the server, which names the angler from the sign-in token, checks the fish is their own
-- landed one, works out the flags and moves the photos. A client may read its own entries and nothing else; an admin
-- may read and update every entry. No client can insert, update or delete directly, so nobody sets their own status,
-- Weighed badge or flags.
alter table public.board_entries enable row level security;
revoke all on public.board_entries from anon, authenticated;
grant select on public.board_entries to authenticated;
grant update (status, weighed, reject_reason, reviewed_by, reviewed_at, flags) on public.board_entries to authenticated;
create policy own_read on public.board_entries for select to authenticated using (user_id = (select auth.uid()));
create policy admin_read on public.board_entries for select to authenticated using ((select public.is_admin()));
create policy admin_review on public.board_entries for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

alter table public.board_review_log enable row level security;
revoke all on public.board_review_log from anon, authenticated;

-- The limits (section 1). State records from the DNR's list, read 18 Dec 2026; records change, so they live here.
insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('board_record_lb_chinook', '47.86', 'lb', false, 'Michigan state record (DNR list, read 2026-12-18). A heavier board entry is not taken.'),
  ('board_record_lb_coho', '30.56', 'lb', false, 'Michigan state record (DNR list, read 2026-12-18). A heavier board entry is not taken.'),
  ('board_record_lb_lake_trout', '61.5', 'lb', false, 'Michigan state record (DNR list, read 2026-12-18). A heavier board entry is not taken.'),
  ('board_record_lb_steelhead', '26.5', 'lb', false, 'Michigan state record (DNR list, read 2026-12-18). A heavier board entry is not taken.'),
  ('board_record_lb_brown_trout', '41.45', 'lb', false, 'Michigan state record (DNR list, read 2026-12-18). A heavier board entry is not taken.'),
  ('board_closer_lb_chinook', '35', 'lb', true, 'A board entry at or above this is flagged for a closer look. It can still be approved.'),
  ('board_closer_lb_coho', '22', 'lb', true, 'A board entry at or above this is flagged for a closer look. It can still be approved.'),
  ('board_closer_lb_lake_trout', '35', 'lb', true, 'A board entry at or above this is flagged for a closer look. It can still be approved.'),
  ('board_closer_lb_steelhead', '20', 'lb', true, 'A board entry at or above this is flagged for a closer look. It can still be approved.'),
  ('board_closer_lb_brown_trout', '30', 'lb', true, 'A board entry at or above this is flagged for a closer look. It can still be approved.'),
  ('board_min_lb', '1.0', 'lb', false, 'The lightest fish a board takes.'),
  ('board_max_age_days', '30', 'days', false, 'A fish goes on the board within this many days of the catch.'),
  ('board_photo_hours', '24', 'h', false, 'A photo taken more than this long from the logged catch time is flagged for the reviewer.')
on conflict (name) do nothing;

-- The photos: a private bucket, JPEG or WebP, 2 MB at most. No storage policy for any client role: the server issues
-- one signed upload address per photo, re-encodes what arrives, and hands out short-lived read addresses to the
-- angler who sent it and to admins. Plain Postgres (local, CI) has no storage schema; there this does nothing.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('board-photos', 'board-photos', false, 2097152, array['image/jpeg', 'image/webp'])
    on conflict (id) do nothing;
  end if;
end $$;
