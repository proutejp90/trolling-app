-- Ask Tern (docs/ASK-TERN.md, 5 and 6): every question asked, what was looked up, the answer shown, whether it
-- passed the check, how long it took and the angler's thumbs. Deleted with the account. A device id stands in for an
-- angler who is not signed in.

create table public.ask_queries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  device_id text check (device_id is null or char_length(device_id) between 8 and 80),
  question text not null check (char_length(question) between 1 and 300),
  -- The question as the cache matches it: lower case, punctuation and extra spaces taken out.
  normalized text not null,
  port_id uuid references public.ports (id) on delete set null,
  kind text not null,
  plan jsonb not null default '{}',
  lookups_used text[] not null default '{}',
  -- A short summary of what each lookup returned, for review. Never another angler's data.
  results_summary jsonb not null default '{}',
  answer text not null,
  emphasis text[] not null default '{}',
  cards jsonb not null default '[]',
  missing text[] not null default '{}',
  followups text[] not null default '{}',
  source_line text not null default '',
  footer text,
  -- Answered without the model: a port, lure or color typed on its own.
  fast_path boolean not null default false,
  check_status text not null check (check_status in ('passed', 'retried', 'template')),
  check_problems text[] not null default '{}',
  model text,
  latency_ms integer not null default 0,
  feedback text check (feedback in ('up', 'down')),
  created_at timestamptz not null default now()
);
create index ask_queries_user_day on public.ask_queries (user_id, created_at desc);
create index ask_queries_device_day on public.ask_queries (device_id, created_at desc);
create index ask_queries_cache on public.ask_queries (normalized, port_id, created_at desc);

-- Row-level security: an angler reads only their own rows; the owner reads them all in admin. The server writes them.
alter table public.ask_queries enable row level security;
create policy own_rows on public.ask_queries for select to authenticated using (user_id = (select auth.uid()));
create policy admin_read on public.ask_queries for select to authenticated using ((select public.is_admin()));
revoke all on public.ask_queries from anon;

insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('ask_daily_limit_signed_in', '20', 'questions', true, 'Ask Tern questions a signed-in angler may ask a day. Fast-path searches (a port, lure or color on its own) do not count.'),
  ('ask_daily_limit_anonymous', '5', 'questions', true, 'Ask Tern questions a device that is not signed in may ask a day.'),
  ('ask_cache_minutes', '30', 'min', true, 'How long an Ask Tern answer is reused for the same question, port and hour. Never for an answer from the angler''s log.'),
  ('ask_max_lookups', '4', 'lookups', true, 'The most lookups Ask Tern runs for one question.')
on conflict (name) do nothing;
