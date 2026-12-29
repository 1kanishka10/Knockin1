-- Knockin Migration: 013_custom_guard_shift.sql
-- Safe to run on top of supabase/schema.sql through supabase/012_visitor_otp.sql.
-- Safe to re-run (idempotent).
--
-- Extends public.appoint_guard so the secretary can appoint a guard with either:
--   - A preset shift slot ('morning' | 'evening' | 'night' for 3 shifts/day,
--     or 'day' | 'night' for 2 shifts/day), OR
--   - A custom daily time window ('custom' + p_shift_start_time + p_shift_end_time).

drop function if exists public.appoint_guard(uuid, uuid, text, text);

create or replace function public.appoint_guard(
  p_society_id uuid,
  p_user_id uuid,
  p_shift text,
  p_gate_name text default 'Main Gate',
  p_shift_start_time time default null,
  p_shift_end_time time default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.memberships%rowtype;
  v_shifts_per_day integer := 3;
  v_shift_key text := lower(btrim(coalesce(p_shift, '')));
  v_start_time time;
  v_end_time time;
  v_gate text := coalesce(nullif(btrim(coalesce(p_gate_name, '')), ''), 'Main Gate');
  v_shift public.guard_shifts%rowtype;
  v_guard_name text;
  v_note text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not public.has_approved_role(p_society_id, 'secretary') then
    raise exception 'Only an approved secretary can appoint guards' using errcode = '42501';
  end if;

  if p_user_id is null or p_user_id = v_uid then
    raise exception 'Secretary cannot appoint themselves as a guard';
  end if;

  if v_shift_key = 'custom' then
    if p_shift_start_time is null or p_shift_end_time is null then
      raise exception 'Enter both start and end time for a custom shift.';
    end if;
    if p_shift_start_time = p_shift_end_time then
      raise exception 'Shift start time and end time must be different.';
    end if;
    v_start_time := p_shift_start_time;
    v_end_time := p_shift_end_time;
    v_note := 'Assigned by secretary (custom: '
      || to_char(v_start_time, 'HH24:MI')
      || ' - '
      || to_char(v_end_time, 'HH24:MI')
      || ' IST)';
  else
    select coalesce(s.shifts_per_day, 3)
      into v_shifts_per_day
    from public.societies s
    where s.id = p_society_id;

    if v_shifts_per_day = 2 then
      case v_shift_key
        when 'day' then
          v_start_time := '06:00:00'::time;
          v_end_time := '18:00:00'::time;
        when 'night' then
          v_start_time := '18:00:00'::time;
          v_end_time := '06:00:00'::time;
        else
          raise exception 'For 2 shifts per day, choose day, night, or custom.';
      end case;
    else
      case v_shift_key
        when 'morning' then
          v_start_time := '06:00:00'::time;
          v_end_time := '14:00:00'::time;
        when 'evening' then
          v_start_time := '14:00:00'::time;
          v_end_time := '22:00:00'::time;
        when 'night' then
          v_start_time := '22:00:00'::time;
          v_end_time := '06:00:00'::time;
        else
          raise exception 'For 3 shifts per day, choose morning, evening, night, or custom.';
      end case;
    end if;

    v_note := 'Assigned by secretary (' || v_shift_key || ' shift)';
  end if;

  select m.*
    into v_target
  from public.memberships m
  where m.society_id = p_society_id
    and m.user_id = p_user_id
  for update;

  if v_target.id is null or v_target.status <> 'approved' then
    raise exception 'Target user must be an approved member of this society';
  end if;

  if v_target.role = 'secretary' then
    raise exception 'Secretary cannot be appointed as a guard';
  end if;

  update public.memberships
  set role = 'guard',
      house_id = null,
      responded_by = v_uid,
      responded_at = now()
  where id = v_target.id;

  delete from public.guard_shifts
  where society_id = p_society_id
    and guard_user_id = p_user_id;

  insert into public.guard_shifts (
    society_id,
    guard_user_id,
    gate_name,
    shift_start,
    shift_end,
    shift_start_time,
    shift_end_time,
    is_active,
    assigned_by,
    change_note,
    updated_at
  )
  values (
    p_society_id,
    p_user_id,
    v_gate,
    null,
    null,
    v_start_time,
    v_end_time,
    true,
    v_uid,
    v_note,
    now()
  )
  returning * into v_shift;

  select p.name into v_guard_name
  from public.profiles p
  where p.id = p_user_id;

  return jsonb_build_object(
    'id', v_shift.id,
    'societyId', v_shift.society_id,
    'guardUserId', v_shift.guard_user_id,
    'guardName', coalesce(v_guard_name, ''),
    'gateName', v_shift.gate_name,
    'shiftStartTime', to_char(v_shift.shift_start_time, 'HH24:MI'),
    'shiftEndTime', to_char(v_shift.shift_end_time, 'HH24:MI'),
    'isActive', v_shift.is_active,
    'changeNote', v_shift.change_note
  );
end;
$$;

revoke all on function public.appoint_guard(uuid, uuid, text, text, time, time) from public, anon;
grant execute on function public.appoint_guard(uuid, uuid, text, text, time, time) to authenticated;
