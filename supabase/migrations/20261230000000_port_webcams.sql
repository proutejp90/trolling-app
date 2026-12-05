-- Cameras at each port (docs/PORT-CAMERAS.md). Public read of active cameras; the owner writes through /api/admin/webcams.
create table if not exists public.port_webcams (
  id uuid primary key default gen_random_uuid(),
  port_id uuid not null references public.ports (id) on delete cascade,
  name text not null,
  operator text not null,
  operator_type text not null check (operator_type in ('federal', 'local', 'commercial')),
  view text not null default '',
  url text not null check (url like 'https://%'),
  embed_kind text not null default 'link' check (embed_kind in ('youtube', 'noaa_still', 'link')),
  -- A YouTube channel or video id, or the full address of NOAA's latest still, copied from NOAA's page.
  embed_ref text,
  permission_note text,
  checked_at timestamptz,
  active boolean not null default true,
  sort integer not null default 0,
  -- Failed weekly checks in a row; two set active to false (part 4).
  failed_checks integer not null default 0,
  unique (port_id, name)
);
create index if not exists port_webcams_port on public.port_webcams (port_id, sort);

alter table public.port_webcams enable row level security;
drop policy if exists port_webcams_read on public.port_webcams;
create policy port_webcams_read on public.port_webcams for select to anon, authenticated using (active);
