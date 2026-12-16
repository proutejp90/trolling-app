-- Prices, phase B (docs/PRICES.md): what matching needs to remember about a listing, and a log of what the
-- owner did in the review queue so the last action can be undone. Additive only.

alter table public.price_listings
  -- Null: matching has not looked at this listing. 'none': the catalog had nothing like it. 'exact': the exact
  -- rule left it for the model. Otherwise the prompt version the model answered under.
  add column if not exists match_tried_version text,
  -- Why a listing is where it is, in the owner's words or the queue's: 'not_in_catalog'.
  add column if not exists match_note text,
  -- Candidates the owner said this listing is not, as "<colorway id>:<model size id>". Never offered again.
  add column if not exists rejected_pairs text[] not null default '{}',
  add column if not exists matched_at timestamptz;
create index if not exists price_listings_to_match on public.price_listings (store_id, first_seen_at) where match_status = 'unmatched';

create table public.price_match_log (
  id bigint generated always as identity primary key,
  -- One press of a key: a bulk Ignore is many rows with one batch, undone together.
  batch uuid not null,
  listing_id uuid not null references public.price_listings (id) on delete cascade,
  admin_id uuid references auth.users (id) on delete set null,
  action text not null check (action in ('confirm', 'pick', 'ignore', 'reject', 'not_in_catalog')),
  -- The listing's match columns before the action.
  before jsonb not null,
  -- The wording this action taught a colour, when it taught one. Undo takes it back.
  alias text,
  alias_colorway_id uuid references public.colorways (id) on delete set null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
create index price_match_log_admin on public.price_match_log (admin_id, id desc) where undone_at is null;

alter table public.price_match_log enable row level security;
create policy admin_read on public.price_match_log for select to authenticated using ((select public.is_admin()));
-- Written by the server only: no insert, update or delete policy.

-- How stores write a maker's name (seed/brand-aliases.ts), for the makers the catalog holds today.
insert into public.brand_aliases (alias, maker_id)
select x.alias, m.id from (values
  ('Michigan Stinger', 'mistinger'),
  ('Michigan Stinger', 'mi stinger'),
  ('Michigan Stinger', 'stinger spoons'),
  ('Cotton Cordell', 'cotton cordel'),
  ('Cotton Cordell', 'cordell'),
  ('Dreamweaver', 'dream weaver'),
  ('Dreamweaver', 'dreamweave'),
  ('Dreamweaver', 'dw'),
  ('Moonshine Lures', 'moonshine lure co'),
  ('Pro-Troll', 'protroll'),
  ('Pro-Troll', 'pro troll'),
  ('Howie Tackle', 'howie'),
  ('Howie Tackle', 'howies'),
  ('Howie Tackle', 'howie s'),
  ('Yakima Bait', 'yakima'),
  ('Yakima Bait', 'yakima bait company'),
  ('A-TOM-MIK', 'atommik'),
  ('A-TOM-MIK', 'atomik'),
  ('A-TOM-MIK', 'a tom mik'),
  ('Wolverine Tackle', 'wolverine'),
  ('Bay Rat Lures', 'bay rat'),
  ('Bandit Lures', 'bandit')
) as x(maker, alias) join public.makers m on m.name = x.maker
on conflict (alias) do nothing;
