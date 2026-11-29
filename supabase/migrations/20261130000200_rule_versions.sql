-- Phase 6, part two: the rule editor.
-- Every change to a rule is kept: what the rule was after the change, who made it and when. The
-- owner can read back through a rule's versions and restore one. Only the owner can read it.
create table public.rule_versions (
  id uuid primary key default gen_random_uuid(),
  rule_code text not null references public.rules (code) on delete cascade on update cascade,
  version int not null check (version >= 1),
  -- What changed: the rule's contents were edited, it was turned on or off, an older version was put back,
  -- or this is the rule as it stood before its first recorded change.
  change text not null check (change in ('edited', 'enabled', 'disabled', 'restored', 'before')),
  snapshot jsonb not null, -- priority, when, recommend, tags, source_note, enabled
  changed_by uuid references auth.users (id) on delete set null,
  changed_at timestamptz not null default now(),
  unique (rule_code, version)
);
create index rule_versions_rule on public.rule_versions (rule_code, version desc);
alter table public.rule_versions enable row level security;
create policy rule_versions_admin_read on public.rule_versions for select to authenticated using ((select public.is_admin()));
revoke all on public.rule_versions from anon;
