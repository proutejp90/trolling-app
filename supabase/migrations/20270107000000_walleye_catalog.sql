-- The walleye catalog (docs/LAKES-WALLEYE-SPEC.md, section 5, build step 6). A size of a model is for salmon and
-- trout or for walleye: the spec's "walleye size tier". Crankbaits and crawler harnesses are walleye sizes, and so
-- are the small spoons. Every size already in the catalog is a salmon and trout size.
alter table public.model_sizes
  add column if not exists target text not null default 'salmon_trout' check (target in ('salmon_trout', 'walleye'));
create index if not exists model_sizes_target on public.model_sizes (target);
