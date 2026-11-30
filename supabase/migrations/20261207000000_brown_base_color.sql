-- Brown joins the base colours (docs/TROUT-CATALOG.md): the owner's answer to "Should brown be added
-- to the color list?". Goby, perch and brown trout patterns were filed as copper or gold until then.
alter table public.patterns drop constraint if exists patterns_base_color_check;
alter table public.patterns add constraint patterns_base_color_check check (base_color in ('red', 'orange', 'yellow', 'chartreuse', 'green', 'blue', 'purple', 'pink', 'white', 'black', 'silver', 'gold', 'copper', 'brown'));
alter table public.patterns drop constraint if exists patterns_secondary_color_check;
alter table public.patterns add constraint patterns_secondary_color_check check (secondary_color in ('red', 'orange', 'yellow', 'chartreuse', 'green', 'blue', 'purple', 'pink', 'white', 'black', 'silver', 'gold', 'copper', 'brown'));
alter table public.colorways drop constraint if exists colorways_base_color_override_check;
alter table public.colorways add constraint colorways_base_color_override_check check (base_color_override in ('red', 'orange', 'yellow', 'chartreuse', 'green', 'blue', 'purple', 'pink', 'white', 'black', 'silver', 'gold', 'copper', 'brown'));
