-- Home's season card (docs/SEASON-CARD.md): one finished card per port and month, worked out from charter_months
-- when they are loaded (src/server/season-card.ts). Home reads one row; nothing is computed on the request path.
-- Read only by the server; no client reads it.
create table public.charter_season (
  port_id uuid not null references public.ports (id) on delete cascade,
  month int not null check (month between 1 and 12),
  -- The card as src/lib/season-card.ts builds it: its state, the years it covers, rows and sentence.
  card jsonb not null,
  built_at timestamptz not null default now(),
  primary key (port_id, month)
);
alter table public.charter_season enable row level security;
