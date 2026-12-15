-- Prices, phase A (docs/PRICES.md): the stores the price job reads, what each lists, and how prices moved.
-- Additive only. The owner's spec named `lure_finishes`; the catalog moved to nine tables since, so a listing
-- points at the two ids the app already uses for a lure: a colorway and a size of a model (DECISIONS, Prices A).

-- Wording stores use for a colour, learned from confirmed matches (phase B).
alter table public.colorways add column if not exists store_aliases text[] not null default '{}';

-- Wording stores use for a maker ("MIStinger", "GREAT LAKES SPOON").
create table public.brand_aliases (
  alias text primary key check (alias = lower(alias)),
  maker_id uuid not null references public.makers (id) on delete cascade
);

create table public.price_stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  domain text not null unique,
  platform text not null default 'shopify' check (platform in ('shopify')),
  currency text not null default 'USD' check (currency in ('USD', 'CAD')),
  -- Set by hand for a Canadian store.
  fx_to_usd numeric(8, 4) not null default 1,
  ships_to_us boolean not null default true,
  -- Null is unknown: shipping is entered by hand from the store's policy page.
  flat_shipping_usd numeric(6, 2),
  free_shipping_min_usd numeric(7, 2),
  -- The owner's own shop.
  is_house_store boolean not null default false,
  status text not null default 'active' check (status in ('active', 'paused', 'blocked')),
  -- The next page of the product list to read. Null starts a new pass.
  sync_cursor int,
  -- When the pass in progress began: a listing not seen since then is gone from the store.
  sync_started_at timestamptz,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.price_stores for each row execute function public.set_updated_at();

create table public.price_listings (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.price_stores (id) on delete cascade,
  external_product_id text not null,
  external_variant_id text not null,
  url text not null,
  vendor text,
  product_title text not null,
  variant_title text,
  sku text,
  product_type text,
  tags text[] not null default '{}',
  -- In the store's currency, as received.
  price numeric(8, 2) not null,
  compare_at_price numeric(8, 2),
  available boolean not null,
  pack_qty int not null default 1 check (pack_qty >= 1),
  -- The lure this listing is: a colour, in a size. Set by matching (phase B).
  colorway_id uuid references public.colorways (id) on delete set null,
  model_size_id uuid references public.model_sizes (id) on delete set null,
  match_status text not null default 'unmatched'
    check (match_status in ('unmatched', 'proposed', 'confirmed', 'rejected', 'ignored')),
  match_confidence numeric(3, 2),
  matched_by text check (matched_by in ('exact', 'model', 'admin')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (store_id, external_variant_id)
);
create index price_listings_lure on public.price_listings (colorway_id, model_size_id) where match_status = 'confirmed';
create index price_listings_status on public.price_listings (match_status);

create table public.price_history (
  id bigint generated always as identity primary key,
  listing_id uuid not null references public.price_listings (id) on delete cascade,
  price numeric(8, 2) not null,
  available boolean not null,
  recorded_at timestamptz not null default now()
);
create index price_history_listing on public.price_history (listing_id, recorded_at desc);

create table public.price_clicks (
  id bigint generated always as identity primary key,
  listing_id uuid not null references public.price_listings (id) on delete cascade,
  rank int,
  clicked_at timestamptz not null default now()
);

-- Row-level security. The server's own connection bypasses it; these are for the API roles.
-- Anyone may read an active store and a confirmed listing. Everything else is for an admin, or for the server alone.
alter table public.brand_aliases enable row level security;
alter table public.price_stores enable row level security;
alter table public.price_listings enable row level security;
alter table public.price_history enable row level security;
alter table public.price_clicks enable row level security;

create policy public_read on public.price_stores for select to anon, authenticated using (status = 'active');
create policy public_read on public.price_listings for select to anon, authenticated using (match_status = 'confirmed');

do $$
declare t text;
begin
  foreach t in array array['brand_aliases', 'price_stores', 'price_listings', 'price_history', 'price_clicks'] loop
    execute format('create policy admin_read on public.%I for select to authenticated using ((select public.is_admin()))', t);
  end loop;
  foreach t in array array['brand_aliases', 'price_stores', 'price_listings'] loop
    execute format('create policy admin_insert on public.%I for insert to authenticated with check ((select public.is_admin()))', t);
    execute format('create policy admin_update on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('create policy admin_delete on public.%I for delete to authenticated using ((select public.is_admin()))', t);
  end loop;
end $$;
-- price_history and price_clicks are written by the server only: no insert, update or delete policy.
