-- The conditions brief and the reports digest (docs/AI-SUMMARIES.md).
--
-- Each summary is stored with the facts it was written from, the prompt version and the model, so a wrong
-- one can be traced. A shared summary has no user; one written from an angler's own probe reading or
-- clarity answer carries their id and is never shown to anyone else. Only the server reads and writes
-- these tables: anglers see a summary through the API, never the table.
create table public.ai_summaries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('conditions', 'reports')),
  port_id uuid not null references public.ports (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  -- What makes two requests the same summary: the day, the time window, the rules cited, and so on.
  cache_key text not null,
  -- A hash of the facts. The same facts within the hour, or ever, reuse the stored summary.
  facts_hash text not null,
  text jsonb not null,
  facts jsonb not null,
  -- 'agent' when the model wrote it and it passed every check; 'template' when the app filled it in.
  source text not null check (source in ('agent', 'template')),
  passed_checks boolean not null,
  rejections jsonb not null default '[]'::jsonb,
  prompt_version text,
  model text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index ai_summaries_lookup on public.ai_summaries (kind, port_id, cache_key, created_at desc);
alter table public.ai_summaries enable row level security;
revoke all on public.ai_summaries from anon, authenticated;

-- One vote per angler per summary. A signed-out angler is told apart by a random id their phone keeps.
create table public.ai_summary_votes (
  id uuid primary key default gen_random_uuid(),
  summary_id uuid not null references public.ai_summaries (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  device_id text check (char_length(device_id) between 8 and 64),
  vote text not null check (vote in ('up', 'down')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (user_id is not null or device_id is not null)
);
create unique index ai_summary_votes_user on public.ai_summary_votes (summary_id, user_id) where user_id is not null;
create unique index ai_summary_votes_device on public.ai_summary_votes (summary_id, device_id) where user_id is null;
create trigger set_updated_at before update on public.ai_summary_votes for each row execute function public.set_updated_at();
alter table public.ai_summary_votes enable row level security;
revoke all on public.ai_summary_votes from anon, authenticated;
