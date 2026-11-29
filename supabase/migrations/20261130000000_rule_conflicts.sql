-- Phase 5b: personal results.
-- When an angler's own log has hits on a finish that a rule excludes, the rule still wins, and the
-- disagreement is kept here for the owner to review in the admin screen (G21). One row per rule,
-- finish, angler and port, holding the newest counts. Only the owner can read it.
create table public.rule_conflicts (
  id uuid primary key default gen_random_uuid(),
  rule_code text not null,
  finish_id uuid not null references public.colorways (id) on delete cascade,
  finish_name text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  port_id uuid not null references public.ports (id) on delete cascade,
  hits int not null check (hits >= 0),
  passes int not null check (passes > 0),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (rule_code, finish_id, user_id, port_id)
);
alter table public.rule_conflicts enable row level security;
create policy rule_conflicts_admin_read on public.rule_conflicts for select to authenticated using ((select public.is_admin()));
revoke all on public.rule_conflicts from anon;
