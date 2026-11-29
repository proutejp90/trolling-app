-- Lure catalog database (build spec, third version). Nine tables that store real lures the way
-- the tackle trade names them: maker, model, size, color. They sit beside `lures` and
-- `lure_finishes` for now; the engine, the seed and the log move onto them in the next step.
-- Elsewhere a "lure" will mean a model_sizes row and a "finish" a colorways row.

create table public.makers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  website text,
  is_house_brand boolean not null default false,
  -- False hides every photo from this maker at once, for when a maker asks for removal.
  photos_allowed boolean not null default true,
  -- A permission on file for this maker's photos: who, when, any terms.
  photo_permission jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.models (
  id uuid primary key default gen_random_uuid(),
  maker_id uuid not null references public.makers (id) on delete restrict,
  name text not null,
  lure_type text not null check (lure_type in ('spoon', 'plug', 'attractor', 'fly', 'meat_rig')),
  attractor_kind text not null default 'none' check (attractor_kind in ('flasher', 'dodger', 'none')),
  body_style text,
  has_rattle boolean not null default false,
  speed_min_mph numeric(3, 1) check (speed_min_mph between 0 and 10),
  speed_max_mph numeric(3, 1) check (speed_max_mph between 0 and 10),
  dive_notes text,
  source_url text,
  -- One generic entry per lure type stands in for a lure that is not listed.
  is_generic boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (maker_id, name),
  check (speed_min_mph is null or speed_max_mph is null or speed_min_mph <= speed_max_mph),
  check (attractor_kind = 'none' or lure_type = 'attractor')
);
create index models_type on public.models (lure_type) where active;

create table public.model_sizes (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.models (id) on delete cascade,
  -- A named tier ("Magnum"), a number ("#4") or inches ("8 in"), as the maker prints it.
  size_label text not null,
  length_in numeric(4, 2) check (length_in > 0),
  weight_oz numeric(5, 2) check (weight_oz > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (model_id, size_label)
);

create table public.pattern_families (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A named color pattern, shared across makers and lure types. Its base color is reviewed once
-- and every maker's version inherits it.
create table public.patterns (
  id uuid primary key default gen_random_uuid(),
  canonical_name text not null unique,
  family_id uuid references public.pattern_families (id) on delete set null,
  base_color text check (base_color in ('red', 'orange', 'yellow', 'chartreuse', 'green', 'blue', 'purple', 'pink', 'white', 'black', 'silver', 'gold', 'copper')),
  secondary_color text check (secondary_color in ('red', 'orange', 'yellow', 'chartreuse', 'green', 'blue', 'purple', 'pink', 'white', 'black', 'silver', 'gold', 'copper')),
  marking text not null default 'none' check (marking in ('none', 'ladder', 'lightning', 'spatter', 'dots', 'stripe', 'scale', 'head')),
  review_status text not null default 'unreviewed' check (review_status in ('unreviewed', 'reviewed', 'disputed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.pattern_aliases (
  id uuid primary key default gen_random_uuid(),
  pattern_id uuid not null references public.patterns (id) on delete cascade,
  alias text not null,
  -- Null when the spelling is in general use and not one maker's.
  maker_id uuid references public.makers (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index pattern_aliases_once on public.pattern_aliases (lower(alias), coalesce(maker_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- One maker's version of a pattern on one model.
create table public.colorways (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references public.models (id) on delete restrict,
  pattern_id uuid references public.patterns (id) on delete set null,
  -- Exactly as the maker prints it. Never rewritten.
  maker_color_name text not null,
  finish_types text[] not null default '{}' check (finish_types <@ array['chrome', 'glow', 'fluorescent', 'uv', 'pearl', 'holographic', 'hammered', 'paint']),
  finish_strength text not null default 'standard' check (finish_strength in ('standard', 'super', 'double')),
  back text check (back in ('silver', 'gold', 'copper', 'white', 'orange', 'pink', 'other')),
  -- Attractors only.
  blade_color text,
  tape text,
  -- One maker's version of a shared pattern can differ from the pattern's reviewed color.
  base_color_override text check (base_color_override in ('red', 'orange', 'yellow', 'chartreuse', 'green', 'blue', 'purple', 'pink', 'white', 'black', 'silver', 'gold', 'copper')),
  edition text not null default 'standard' check (edition in ('standard', 'exclusive', 'custom', 'limited')),
  exclusive_to text,
  -- A dropped color is marked, never deleted: a logged pass may point to it.
  discontinued boolean not null default false,
  source_url text,
  last_checked date,
  parse_status text not null default 'needs_review' check (parse_status in ('parsed', 'needs_review')),
  -- An angler's submission is visible only to them until the owner approves it.
  submitted_by uuid references auth.users (id) on delete set null,
  approved boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (model_id, maker_color_name)
);
create index colorways_pattern on public.colorways (pattern_id);
create index colorways_review on public.colorways (created_at desc) where parse_status = 'needs_review';

create table public.skus (
  id uuid primary key default gen_random_uuid(),
  colorway_id uuid not null references public.colorways (id) on delete cascade,
  model_size_id uuid not null references public.model_sizes (id) on delete cascade,
  -- The maker's part number: the stable key where one exists.
  maker_code text,
  upc text,
  -- Only the owner's own lures carry a shop link.
  shop_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (colorway_id, model_size_id)
);
create index skus_maker_code on public.skus (maker_code) where maker_code is not null;

-- One photo of a colorway, or of a model when no colorway photo exists.
create table public.lure_photos (
  id uuid primary key default gen_random_uuid(),
  colorway_id uuid references public.colorways (id) on delete cascade,
  model_id uuid references public.models (id) on delete cascade,
  sku_id uuid references public.skus (id) on delete set null,
  storage_path text not null unique,
  source_type text not null check (source_type in ('own', 'maker', 'retailer', 'angler')),
  source_url text,
  credit text,
  rights_status text not null default 'unverified' check (rights_status in ('owned', 'permission_granted', 'permission_requested', 'unverified')),
  is_primary boolean not null default false,
  width int check (width > 0),
  height int check (height > 0),
  uploaded_by uuid references auth.users (id) on delete set null,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (colorway_id is not null or model_id is not null)
);
create unique index lure_photos_one_primary_colorway on public.lure_photos (colorway_id) where is_primary and colorway_id is not null;
create unique index lure_photos_source_once on public.lure_photos (source_url) where source_url is not null;

-- A colorway can be recommended only when its base color is known: from its own override, or
-- from a pattern someone has reviewed. Without one it can be listed and logged, never recommended on color.
create view public.colorway_colors with (security_invoker = true) as
  select c.id as colorway_id, c.model_id, c.pattern_id, c.maker_color_name,
         coalesce(c.base_color_override, case when p.review_status = 'reviewed' then p.base_color end) as base_color,
         p.secondary_color, coalesce(p.marking, 'none') as marking, c.finish_types, c.finish_strength, c.back,
         coalesce(c.base_color_override, case when p.review_status = 'reviewed' then p.base_color end) is not null and not c.discontinued and c.approved as eligible
  from public.colorways c left join public.patterns p on p.id = c.pattern_id;

do $$
declare t text;
begin
  foreach t in array array['makers', 'models', 'model_sizes', 'pattern_families', 'patterns', 'pattern_aliases', 'colorways', 'skus', 'lure_photos'] loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy admin_insert on public.%I for insert to authenticated with check ((select public.is_admin()))', t);
    execute format('create policy admin_update on public.%I for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t);
    execute format('create policy admin_delete on public.%I for delete to authenticated using ((select public.is_admin()))', t);
  end loop;
  -- Public read for the catalog proper.
  foreach t in array array['makers', 'models', 'model_sizes', 'pattern_families', 'patterns', 'pattern_aliases', 'skus'] loop
    execute format('create policy public_read on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- A submitted colorway is the submitter's alone until approved. Visitors get their own rule:
-- they may not call is_admin(), so it cannot appear in a rule that applies to them.
create policy public_read on public.colorways for select to anon using (approved);
create policy signed_in_read on public.colorways for select to authenticated
  using (approved or submitted_by = (select auth.uid()) or (select public.is_admin()));
create policy angler_submit on public.colorways for insert to authenticated
  with check (submitted_by = (select auth.uid()) and not approved and parse_status = 'needs_review');

-- Catalog photos are public. An angler's own photo is theirs alone unless the owner approves it for the catalog.
create policy public_read on public.lure_photos for select to anon using (not hidden and source_type <> 'angler');
create policy signed_in_read on public.lure_photos for select to authenticated
  using ((not hidden and source_type <> 'angler') or uploaded_by = (select auth.uid()) or (select public.is_admin()));
create policy angler_upload on public.lure_photos for insert to authenticated
  with check (source_type = 'angler' and uploaded_by = (select auth.uid()) and rights_status = 'owned');

grant select on public.colorway_colors to anon, authenticated;

insert into public.thresholds (name, value, unit, is_owner_estimate, note) values
  ('show_unverified_photos', '1', 'yes/no', false, 'Whether photos with no permission on file are shown. 1 shows them, by the owner''s choice; 0 falls back to the model photo, then a swatch.')
on conflict (name) do nothing;
