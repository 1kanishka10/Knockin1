-- Knockin Migration: 014_navigation_and_member_mgmt.sql
-- Safe to run on top of supabase/schema.sql through supabase/013_custom_guard_shift.sql.
-- Safe to re-run (idempotent). Keeps RLS enabled, zero anon access, and
-- set search_path = '' on every SECURITY DEFINER function.
--
-- Adds RPCs for missing navigation/management actions:
--   1. public.cancel_my_join_request()        — pending user withdraws their request
--   2. public.regenerate_society_code(uuid)   — secretary rotates the society join code
--   3. public.remove_society_member(uuid,uuid)— secretary removes a member & their shifts

-- 1. Cancel my pending join request (so the user can re-apply or fix flat/code)
create or replace function public.cancel_my_join_request()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted public.memberships%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  delete from public.memberships m
  where m.user_id = v_uid
    and m.status = 'pending'
  returning m.* into v_deleted;

  if v_deleted.id is null then
    raise exception 'No pending join request found to cancel.';
  end if;

  return jsonb_build_object(
    'cancelled', true,
    'membershipId', v_deleted.id
  );
end;
$$;

-- 2. Regenerate society join code (secretary only)
create or replace function public.regenerate_society_code(p_society_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_new_code text;
  v_attempt integer := 0;
  v_i integer;
  v_updated public.societies%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not public.has_approved_role(p_society_id, 'secretary') then
    raise exception 'Only an approved secretary can regenerate the join code.' using errcode = '42501';
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_new_code := '';
    for v_i in 1..6 loop
      v_new_code := v_new_code || substr(v_chars, 1 + floor(random() * length(v_chars))::integer, 1);
    end loop;

    exit when not exists (
      select 1 from public.societies s where s.code = v_new_code
    );

    if v_attempt >= 25 then
      raise exception 'Could not generate a unique join code. Please try again.';
    end if;
  end loop;

  update public.societies
  set code = v_new_code
  where id = p_society_id
  returning * into v_updated;

  if v_updated.id is null then
    raise exception 'Society not found.';
  end if;

  return jsonb_build_object(
    'societyId', v_updated.id,
    'societyCode', v_updated.code
  );
end;
$$;

-- 3. Remove an approved/pending/rejected member from the society (secretary only, never self)
create or replace function public.remove_society_member(
  p_society_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.memberships%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not public.has_approved_role(p_society_id, 'secretary') then
    raise exception 'Only an approved secretary can remove members.' using errcode = '42501';
  end if;

  if p_user_id is null or p_user_id = v_uid then
    raise exception 'You cannot remove yourself from the society.';
  end if;

  select m.*
    into v_target
  from public.memberships m
  where m.society_id = p_society_id
    and m.user_id = p_user_id
  for update;

  if v_target.id is null then
    raise exception 'Member not found in this society.';
  end if;

  if v_target.role = 'secretary' then
    raise exception 'Cannot remove a secretary membership.';
  end if;

  delete from public.guard_shifts
  where society_id = p_society_id
    and guard_user_id = p_user_id;

  delete from public.memberships
  where id = v_target.id;

  return jsonb_build_object(
    'removed', true,
    'userId', p_user_id
  );
end;
$$;

revoke all on function public.cancel_my_join_request() from public, anon;
revoke all on function public.regenerate_society_code(uuid) from public, anon;
revoke all on function public.remove_society_member(uuid, uuid) from public, anon;

grant execute on function public.cancel_my_join_request() to authenticated;
grant execute on function public.regenerate_society_code(uuid) to authenticated;
grant execute on function public.remove_society_member(uuid, uuid) to authenticated;
