-- ==========================================================================
-- IAIT accounts system: profiles, roles, RLS, triggers, RPC, avatar storage.
-- Run this file in the Supabase SQL editor (or with `supabase db push`).
-- Safe to re-run: tables, functions, policies and triggers are replaced.
-- ==========================================================================

-- --------------------------------------------------------------------------
-- 1. Profiles table
-- --------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  email text not null,
  branch text not null check (branch in ('Motijheel', 'Banasree', 'Mugda')),
  class_level smallint not null check (class_level between 3 and 10),
  section text not null check (char_length(btrim(section)) between 1 and 10),
  roll text not null check (char_length(btrim(roll)) between 1 and 20),
  interests text[] not null check (
    cardinality(interests) >= 1
    and interests <@ array[
      'Graphics Designing',
      'Website Development',
      'Programming',
      'Robotics',
      'Video Editing',
      'Game Development',
      'Content Writing',
      'Presentation Design'
    ]::text[]
  ),
  phone text null check (phone is null or char_length(phone) <= 30),
  bio text null check (bio is null or char_length(bio) <= 1000),
  avatar_path text null,
  avatar_updated_at timestamptz null,
  role text not null default 'member' check (role in ('member', 'admin')),
  status text not null default 'active' check (status in ('active', 'alumni', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- --------------------------------------------------------------------------
-- 2. Helper functions (locked search_path, security definer where needed)
-- --------------------------------------------------------------------------

-- Active admins only. A suspended/alumni admin does not pass this check.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.status = 'active'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- Keep updated_at current on every profile update.
create or replace function public.set_profiles_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.set_profiles_updated_at() from public;

-- --------------------------------------------------------------------------
-- 3. Signup + email sync triggers on auth.users
-- --------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_interests text[];
begin
  select coalesce(array_agg(distinct value), '{}'::text[])
  into v_interests
  from jsonb_array_elements_text(
    case
      when jsonb_typeof(meta -> 'interests') = 'array' then meta -> 'interests'
      else '[]'::jsonb
    end
  ) as t(value);

  insert into public.profiles (
    id,
    full_name,
    email,
    branch,
    class_level,
    section,
    roll,
    interests,
    phone,
    bio
  )
  values (
    new.id,
    btrim(coalesce(meta ->> 'full_name', '')),
    new.email,
    btrim(coalesce(meta ->> 'branch', '')),
    (meta ->> 'class_level')::smallint,
    btrim(coalesce(meta ->> 'section', '')),
    btrim(coalesce(meta ->> 'roll', '')),
    v_interests,
    nullif(btrim(coalesce(meta ->> 'phone', '')), ''),
    nullif(btrim(coalesce(meta ->> 'bio', '')), '')
  );

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    -- Mark this transaction as an auth sync so the profile guard allows the
    -- email change even when the request comes from a non-admin user.
    perform set_config('app.email_sync', 'on', true);
    update public.profiles
    set email = new.email
    where id = new.id;
    perform set_config('app.email_sync', 'off', true);
  end if;
  return new;
end;
$$;

revoke all on function public.handle_user_email_update() from public;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row execute function public.handle_user_email_update();

-- --------------------------------------------------------------------------
-- 4. Profiles triggers: updated_at + role/status guard
-- --------------------------------------------------------------------------

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_profiles_updated_at();

create or replace function public.guard_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- auth.uid() is null for SQL editor / service-role calls, so seeding the
  -- first admin from the SQL editor works. Anonymous clients cannot update
  -- profiles because RLS has no policy for anon.
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.status is distinct from old.status then
      raise exception 'Only admins can change role or status.'
        using errcode = '42501';
    end if;
    -- Profiles.email must follow auth.users.email. Non-admins cannot change it
    -- directly; only the auth email-sync trigger can, via the flag it sets.
    if new.email is distinct from old.email
       and coalesce(current_setting('app.email_sync', true), '') <> 'on' then
      raise exception 'Only admins can change email.'
        using errcode = '42501';
    end if;
  end if;

  -- Never allow the last active admin to be demoted or suspended.
  if old.role = 'admin' and old.status = 'active'
     and (new.role is distinct from 'admin' or new.status is distinct from 'active') then
    if (
      select count(*)
      from public.profiles
      where role = 'admin' and status = 'active'
    ) <= 1 then
      raise exception 'Cannot remove the last active admin.'
        using errcode = '22023';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_profile_privileges() from public;

drop trigger if exists profiles_guard_privileges on public.profiles;
create trigger profiles_guard_privileges
  before update on public.profiles
  for each row execute function public.guard_profile_privileges();

-- --------------------------------------------------------------------------
-- 5. Row Level Security on profiles
-- --------------------------------------------------------------------------

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- No DELETE policy for clients: deletion must go through admin_delete_member(),
-- which removes the auth.users row (cascades to profiles) and enforces the
-- self-delete and last-admin guards.
drop policy if exists "profiles_delete_admin_only" on public.profiles;

-- No INSERT policy for clients: only the security-definer signup trigger
-- creates profile rows.

-- --------------------------------------------------------------------------
-- 6. Admin RPC: delete a member (auth.users row cascades to profiles)
-- --------------------------------------------------------------------------

create or replace function public.admin_delete_member(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not authorized.' using errcode = '42501';
  end if;

  if target = auth.uid() then
    raise exception 'You cannot delete your own account here.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.profiles
    where id = target and role = 'admin' and status = 'active'
  ) and (
    select count(*) from public.profiles
    where role = 'admin' and status = 'active'
  ) <= 1 then
    raise exception 'Cannot delete the last active admin.' using errcode = '22023';
  end if;

  delete from auth.users where id = target;
end;
$$;

revoke all on function public.admin_delete_member(uuid) from public;
grant execute on function public.admin_delete_member(uuid) to authenticated;

-- --------------------------------------------------------------------------
-- 7. Private avatar storage bucket + policies
-- --------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars_select_own_or_admin" on storage.objects;
create policy "avatars_select_own_or_admin"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and name = (storage.foldername(name))[1] || '/avatar.webp'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.is_admin()
    )
  );

drop policy if exists "avatars_insert_own_or_admin" on storage.objects;
create policy "avatars_insert_own_or_admin"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and name = (storage.foldername(name))[1] || '/avatar.webp'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.is_admin()
    )
  );

drop policy if exists "avatars_update_own_or_admin" on storage.objects;
create policy "avatars_update_own_or_admin"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and name = (storage.foldername(name))[1] || '/avatar.webp'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.is_admin()
    )
  )
  with check (
    bucket_id = 'avatars'
    and name = (storage.foldername(name))[1] || '/avatar.webp'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.is_admin()
    )
  );

drop policy if exists "avatars_delete_own_or_admin" on storage.objects;
create policy "avatars_delete_own_or_admin"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and name = (storage.foldername(name))[1] || '/avatar.webp'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.is_admin()
    )
  );
