-- Growing the catalog from the log (docs/ACCOUNTS-PRIVACY.md, "Grow the catalog").
--
-- A pass can name a lure the catalog lacks, in the angler's own words. Each night the words of
-- anglers who said yes are gathered into a review queue for the owner, with how often and by how
-- many anglers each was logged. The queue names no angler, and a lure nobody who said yes logs any
-- more leaves it. The owner approves, merges or rejects; nothing is added to the catalog by itself.
alter table public.passes
  add column lure_name_text text check (char_length(lure_name_text) between 1 and 80),
  add column lure_size_text text check (char_length(lure_size_text) between 1 and 40),
  add column lure_color_text text check (char_length(lure_color_text) between 1 and 60);

create table public.catalog_submissions (
  id uuid primary key default gen_random_uuid(),
  -- The words folded to lower case with spaces collapsed, with the lure type: two anglers typing the same lure meet here.
  key text not null unique,
  raw_name text not null,
  lure_type text not null check (lure_type in ('spoon', 'flasher_fly', 'meat_rig', 'plug')),
  size_text text,
  color_text text,
  times_logged int not null check (times_logged > 0),
  anglers int not null check (anglers > 0),
  status text not null default 'new' check (status in ('new', 'approved', 'merged', 'rejected')),
  merged_into uuid references public.models (id) on delete set null,
  decided_at timestamptz,
  built_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'merged' or merged_into is not null)
);
create trigger set_updated_at before update on public.catalog_submissions for each row execute function public.set_updated_at();
alter table public.catalog_submissions enable row level security;
create policy catalog_submissions_admin_read on public.catalog_submissions for select to authenticated using ((select public.is_admin()));
revoke all on public.catalog_submissions from anon;

-- The nightly rebuild: counts and words are replaced; the owner's decision on a lure still in the queue is kept.
create or replace function public.replace_catalog_submissions(rows jsonb, built timestamptz) returns int
language plpgsql set search_path = '' as $$
declare n int;
begin
  delete from public.catalog_submissions s where not exists (select 1 from jsonb_to_recordset(rows) as r(key text) where r.key = s.key);
  insert into public.catalog_submissions (key, raw_name, lure_type, size_text, color_text, times_logged, anglers, built_at)
  select r.key, r.raw_name, r.lure_type, r.size_text, r.color_text, r.times_logged, r.anglers, built
  from jsonb_to_recordset(rows) as r(key text, raw_name text, lure_type text, size_text text, color_text text, times_logged int, anglers int)
  on conflict (key) do update set raw_name = excluded.raw_name, size_text = excluded.size_text, color_text = excluded.color_text,
    times_logged = excluded.times_logged, anglers = excluded.anglers, built_at = excluded.built_at;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.replace_catalog_submissions(jsonb, timestamptz) from public, anon, authenticated;
