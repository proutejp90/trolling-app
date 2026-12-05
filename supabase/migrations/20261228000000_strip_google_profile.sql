-- Sign in with Google keeps only the email (docs/ACCOUNTS-PRIVACY.md, Sign-in).
-- Google hands Supabase the angler's name and picture with every sign-in, and Supabase writes them into
-- auth.users.raw_user_meta_data and auth.identities.identity_data. The privacy page says only the email is kept,
-- so a trigger takes those keys out before each row is written. The email, sub and other sign-in keys stay.

-- Local and CI Postgres only: the shim's auth tables lack these. On Supabase both already exist, so nothing here runs.
do $$ begin
  if not exists (select from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'raw_user_meta_data') then
    alter table auth.users add column raw_user_meta_data jsonb;
  end if;
  if to_regclass('auth.identities') is null then
    create table auth.identities (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users (id) on delete cascade,
      provider text not null,
      identity_data jsonb not null default '{}'
    );
  end if;
end $$;

create or replace function public.strip_profile_keys(data jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(data, '{}'::jsonb) - array['name', 'full_name', 'given_name', 'family_name', 'nickname', 'avatar_url', 'picture']
$$;

-- Supabase's sign-in service writes these rows as its own role, which cannot call strip_profile_keys once it is
-- revoked below. Security definer runs the two trigger functions as their owner instead; the empty search_path keeps that safe.
create or replace function public.strip_google_profile_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.raw_user_meta_data := public.strip_profile_keys(new.raw_user_meta_data);
  return new;
end $$;

create or replace function public.strip_google_profile_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.identity_data := public.strip_profile_keys(new.identity_data);
  return new;
end $$;

-- Not callable through the API.
revoke execute on function public.strip_profile_keys(jsonb), public.strip_google_profile_user(), public.strip_google_profile_identity() from public, anon, authenticated;

drop trigger if exists strip_google_profile on auth.users;
create trigger strip_google_profile before insert or update of raw_user_meta_data on auth.users
  for each row execute function public.strip_google_profile_user();

drop trigger if exists strip_google_profile on auth.identities;
create trigger strip_google_profile before insert or update of identity_data on auth.identities
  for each row execute function public.strip_google_profile_identity();

-- Anyone who signed in with Google before this ran.
update auth.users set raw_user_meta_data = raw_user_meta_data where raw_user_meta_data ?| array['name', 'full_name', 'given_name', 'family_name', 'nickname', 'avatar_url', 'picture'];
update auth.identities set identity_data = identity_data where identity_data ?| array['name', 'full_name', 'given_name', 'family_name', 'nickname', 'avatar_url', 'picture'];
