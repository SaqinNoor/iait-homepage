-- ==========================================================================
-- IAIT accounts: self-service account deletion.
-- Run this file after 0001_accounts.sql. Safe to re-run.
-- ==========================================================================

-- Lets a signed-in member delete their own account. Deletes the auth.users
-- row, which cascades to public.profiles. The frontend asks for the current
-- password and a typed confirmation before calling this RPC.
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

revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;
