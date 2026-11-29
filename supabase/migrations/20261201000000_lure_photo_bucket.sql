-- Where catalog photos are kept: one public bucket, WebP only, read by anyone through its public
-- address. Only the seed job writes to it, with the service key, so it needs no write policy.
-- An angler's private photo will go in a bucket of its own, never here.
-- Plain Postgres (local, CI) has no storage schema; there this does nothing.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('lure-photos', 'lure-photos', true, 2097152, array['image/webp'])
    on conflict (id) do nothing;
  end if;
end $$;
