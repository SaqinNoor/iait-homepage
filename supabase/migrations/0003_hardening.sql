-- ==========================================================================
-- IAIT accounts: security and integrity hardening.
-- Run this file after 0001_accounts.sql and 0002_self_delete.sql.
-- Safe to re-run.
-- ==========================================================================

-- --------------------------------------------------------------------------
-- 1. Lock down function execute grants
-- --------------------------------------------------------------------------
-- Supabase grants EXECUTE on new public functions to anon/authenticated by
-- default, so revoking from PUBLIC alone is not enough.

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.handle_user_email_update() from public, anon, authenticated;
revoke all on function public.set_profiles_updated_at() from public, anon, authenticated;
revoke all on function public.guard_profile_privileges() from public, anon, authenticated;

revoke all on function public.admin_delete_member(uuid) from public, anon;
grant execute on function public.admin_delete_member(uuid) to authenticated;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- --------------------------------------------------------------------------
-- 2. Signup trigger: enforce the strict roll and phone rules server-side
-- --------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb;
  v_interests text[];
  v_roll text;
  v_phone text;
  v_class_raw text;
  v_class smallint;
begin
  meta := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_roll := btrim(coalesce(meta ->> 'roll', ''));
  v_phone := nullif(btrim(coalesce(meta ->> 'phone', '')), '');
  v_class_raw := btrim(coalesce(meta ->> 'class_level', ''));

  if v_roll !~ '^[0-9]{2}$' then
    raise exception 'Roll must be exactly 2 digits.' using errcode = '23514';
  end if;

  if v_phone is not null and v_phone !~ '^01[3-9][0-9]{8}$' then
    raise exception 'Enter an 11-digit BD phone number starting with 01.' using errcode = '23514';
  end if;

  if v_class_raw !~ '^[0-9]{1,2}$' then
    raise exception 'Choose a class from 3 to 10.' using errcode = '23514';
  end if;
  v_class := v_class_raw::smallint;
  if v_class < 3 or v_class > 10 then
    raise exception 'Choose a class from 3 to 10.' using errcode = '23514';
  end if;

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
    v_class,
    btrim(coalesce(meta ->> 'section', '')),
    v_roll,
    v_interests,
    v_phone,
    nullif(btrim(coalesce(meta ->> 'bio', '')), '')
  );

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- 3. Profile guard: immutable id, synced email, race-safe last-admin check
-- --------------------------------------------------------------------------

create or replace function public.guard_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'Profile id cannot be changed.' using errcode = '42501';
  end if;

  -- auth.uid() is null for SQL editor / service-role calls, so seeding the
  -- first admin from the SQL editor still works. Anonymous clients cannot
  -- update profiles because RLS has no policy for anon.
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.status is distinct from old.status then
      raise exception 'Only admins can change role or status.'
        using errcode = '42501';
    end if;
  end if;

  -- Profiles.email must always follow auth.users.email. Only the auth sync
  -- trigger (transaction-local flag) or a service/SQL editor call may update it.
  if new.email is distinct from old.email
     and auth.uid() is not null
     and coalesce(current_setting('app.email_sync', true), '') <> 'on' then
    raise exception 'Email can only be changed through your sign-in account.'
      using errcode = '42501';
  end if;

  -- Serialize last-admin checks so two concurrent demotions or deletions
  -- cannot remove the final active admin together.
  if old.role = 'admin' and old.status = 'active'
     and (new.role is distinct from 'admin' or new.status is distinct from 'active') then
    perform pg_advisory_xact_lock(hashtext('iait.active_admin_guard'));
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

revoke all on function public.guard_profile_privileges() from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- 4. Deletion RPCs: same advisory lock for last-admin checks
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

  perform pg_advisory_xact_lock(hashtext('iait.active_admin_guard'));

  -- Re-check after waiting for the lock: another admin may have removed this
  -- caller while this transaction was queued.
  if not public.is_admin() then
    raise exception 'Not authorized.' using errcode = '42501';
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

revoke all on function public.admin_delete_member(uuid) from public, anon;
grant execute on function public.admin_delete_member(uuid) to authenticated;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in to delete your account.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('iait.active_admin_guard'));

  -- Never leave the club without an active admin.
  if exists (
    select 1 from public.profiles
    where id = uid and role = 'admin' and status = 'active'
  ) and (
    select count(*) from public.profiles
    where role = 'admin' and status = 'active'
  ) <= 1 then
    raise exception 'You are the last active admin. Make another member an admin before deleting your account.'
      using errcode = '22023';
  end if;

  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
