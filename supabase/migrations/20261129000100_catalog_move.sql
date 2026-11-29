-- Lure catalog, part two: the app moves onto the nine catalog tables.
--
-- The placeholder lures are carried over with their ids kept: a size of a model takes the id of
-- the old lure, a colorway the id of the old finish. Every stored recommendation and logged pass
-- therefore still points at the same thing. From here on `lure_id` means a model_sizes row and
-- `finish_id` a colorways row.
--
-- The two old tables stay as the placeholder's source until the owner's approved seed file
-- replaces it. Nothing reads them but this function.
create or replace function public.sync_placeholder_catalog() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.makers (name, is_house_brand) values ('Generic', false), ('House', true) on conflict (name) do nothing;

  -- A house lure's name starts with the maker's, so the model keeps the rest: "House" + "plug, small".
  insert into public.models (maker_id, name, lure_type, attractor_kind, body_style, speed_min_mph, speed_max_mph, dive_notes, is_generic, active)
  select k.id, case when l.is_house_brand then regexp_replace(l.name, '^House ', '') else l.name end, l.lure_type,
         case when l.lure_type = 'attractor' then 'flasher' else 'none' end, l.body_style, l.speed_min_mph, l.speed_max_mph, l.dive_notes, not l.is_house_brand, l.active
  from public.lures l join public.makers k on k.name = case when l.is_house_brand then 'House' else 'Generic' end
  on conflict (maker_id, name) do nothing;

  insert into public.model_sizes (id, model_id, size_label, length_in, active)
  select l.id, m.id, coalesce(trim(trailing '.' from to_char(l.size_in, 'FM990.99')) || ' in', 'One size'), l.size_in, l.active
  from public.lures l
  join public.makers k on k.name = case when l.is_house_brand then 'House' else 'Generic' end
  join public.models m on m.maker_id = k.id and m.name = case when l.is_house_brand then regexp_replace(l.name, '^House ', '') else l.name end
  on conflict do nothing;

  -- One pattern per finish name, shared by every lure that carries it. The color the rules reason
  -- on was set by hand in the placeholder, so these count as reviewed.
  insert into public.patterns (canonical_name, base_color, secondary_color, marking, review_status)
  select distinct on (f.name) f.name, f.color_family,
         case when f.pattern like '% back' then split_part(f.pattern, ' ', 1) end,
         case when f.pattern = 'ladderback' then 'ladder' else 'none' end, 'reviewed'
  from public.lure_finishes f order by f.name, f.created_at
  on conflict (canonical_name) do nothing;

  insert into public.colorways (id, model_id, pattern_id, maker_color_name, finish_types, parse_status, discontinued, last_checked)
  select f.id, s.model_id, p.id, f.name, f.finish_types, 'parsed', not f.active, current_date
  from public.lure_finishes f join public.model_sizes s on s.id = f.lure_id join public.patterns p on p.canonical_name = f.name
  on conflict do nothing;

  insert into public.skus (colorway_id, model_size_id, shop_url)
  select c.id, s.id, l.shop_url from public.colorways c join public.model_sizes s on s.model_id = c.model_id join public.lures l on l.id = s.id
  on conflict (colorway_id, model_size_id) do nothing;
end $$;
revoke execute on function public.sync_placeholder_catalog() from public, anon, authenticated;
grant execute on function public.sync_placeholder_catalog() to service_role;

select public.sync_placeholder_catalog();

-- Passes now point at the catalog proper. Ids were kept, so no row changes.
alter table public.passes drop constraint passes_lure_id_fkey, drop constraint passes_finish_id_fkey, drop constraint passes_attractor_id_fkey, drop constraint passes_attractor_finish_id_fkey;
alter table public.passes
  add constraint passes_lure_id_fkey foreign key (lure_id) references public.model_sizes (id),
  add constraint passes_finish_id_fkey foreign key (finish_id) references public.colorways (id),
  add constraint passes_attractor_id_fkey foreign key (attractor_id) references public.model_sizes (id),
  add constraint passes_attractor_finish_id_fkey foreign key (attractor_finish_id) references public.colorways (id);
