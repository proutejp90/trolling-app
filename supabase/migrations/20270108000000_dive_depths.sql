-- Dive depths (docs/LAKES-WALLEYE-SPEC.md, section 7, build step 7). A pass can be marked as having ticked bottom;
-- the depth it measured is kept in dive_observations, tied to the pass so it is written once and goes when the pass does.
alter table public.passes
  add column if not exists ticked_bottom boolean not null default false;
alter table public.dive_observations
  add column if not exists pass_id uuid unique references public.passes (id) on delete cascade;
-- The shared figure is looked up by lure and method.
create index if not exists dive_observations_shared on public.dive_observations (lure_model_id, method) where method = 'ticked_bottom';
