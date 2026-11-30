-- Accounts and privacy, part one (docs/ACCOUNTS-PRIVACY.md).
--
-- Each angler's answers: whether their log may be used, combined with others and without their
-- name, to improve the catalog and advice; whether they share catch reports (not built yet, so it
-- stays null); and which version of the privacy page they saw. A row is written when the angler
-- answers the question at first sign-in, and goes when the account goes.
create table public.angler_choices (
  user_id uuid primary key references auth.users (id) on delete cascade,
  improve_app text check (improve_app in ('yes', 'no')),
  shared_reports text check (shared_reports in ('yes', 'no')),
  privacy_version_seen text,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.angler_choices for each row execute function public.set_updated_at();
alter table public.angler_choices enable row level security;
-- The server reads and writes it for the signed-in angler; through the API an angler sees only their own.
create policy angler_choices_own on public.angler_choices for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.angler_choices from anon;
