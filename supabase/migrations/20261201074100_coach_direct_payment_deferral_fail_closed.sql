-- Temporary coach-directed fitness booking payment exception, requested 2026-12-01.
-- No payment or balance records are changed. Other booking checks remain intact.
CREATE OR REPLACE FUNCTION private.confirm_booking_core(p_booking_id uuid, p_slot_id uuid DEFAULT NULL::uuid, p_assigned_coach_user_id uuid DEFAULT NULL::uuid, p_require_pending boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_booking public.bookings%rowtype;
  v_member public.members%rowtype;
  v_slot public.schedule_slots%rowtype;
  v_slot_id uuid;
  v_coach uuid;
  v_elig jsonb;
  v_member_package uuid;
  v_sessions_left integer;
  v_confirmed_count integer;
  v_future_confirmed integer;
  v_duration integer;
begin
  select * into v_booking from public.bookings where id=p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if p_require_pending and v_booking.status<>'pending' then raise exception 'Booking is no longer pending'; end if;
  select * into v_member from public.members where id=v_booking.member_id;

  v_slot_id:=coalesce(p_slot_id,v_booking.slot_id);
  if v_slot_id is null then
    v_coach:=coalesce(p_assigned_coach_user_id,v_booking.requested_coach_user_id);
    if v_coach is null then raise exception 'Assign a coach before confirming a custom request'; end if;
    v_duration:=v_booking.requested_duration_minutes;
    insert into public.schedule_slots(coach_user_id,branch,session_type,session_label,start_at,end_at,capacity,status,created_by)
    values(v_coach,v_booking.branch,v_booking.session_type,v_booking.session_label,v_booking.requested_start_at,v_booking.requested_start_at+make_interval(mins=>v_duration),1,'open',(select auth.uid()))
    returning id into v_slot_id;
  end if;

  select * into v_slot from public.schedule_slots where id=v_slot_id for update;
  if not found or v_slot.status<>'open' then raise exception 'Slot is not open'; end if;
  if v_booking.request_kind in ('slot','custom') and v_member.branch<>v_slot.branch then raise exception 'Member branch does not match slot branch'; end if;
  if v_booking.session_type<>v_slot.session_type then raise exception 'Booking/package service does not match slot'; end if;
  if v_booking.session_label is not null and v_slot.session_label is not null and v_booking.session_label<>v_slot.session_label then
    raise exception 'Session label does not match slot';
  end if;

  select count(*) into v_confirmed_count from public.bookings where slot_id=v_slot.id and status='confirmed' and id<>v_booking.id;
  if v_confirmed_count >= v_slot.capacity then raise exception 'Slot capacity is full'; end if;

  v_coach:=coalesce(p_assigned_coach_user_id,v_slot.coach_user_id,v_booking.requested_coach_user_id);
  if v_coach is null then raise exception 'Coach assignment required'; end if;
  -- Serialize confirmations for this coach. Separate slots still share a coach-wide limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bearfit-confirm-coach:' || v_coach::text,0));
  if v_slot.session_label in ('Strength & Conditioning','Cardio') then
    if not exists (
      select 1 from public.coaches c
      where c.user_id=v_coach and c.is_active and not coalesce(c.is_demo,false)
        and c.branch=v_slot.branch
        and c.scheduling_specialization=(case when v_slot.session_label='Cardio' then 'cardio' else 'strength_conditioning' end)
    ) then raise exception 'Choose an active % coach at this branch', v_slot.session_label; end if;
  end if;
  -- A member cannot confirm overlapping appointments with different coaches.
  if exists(
    select 1 from public.bookings b where b.member_id=v_member.id and b.status='confirmed' and b.id<>v_booking.id
      and pg_catalog.tstzrange(b.start_at,b.end_at,'[)') && pg_catalog.tstzrange(v_slot.start_at,v_slot.end_at,'[)')
  ) then raise exception 'Member already has a confirmed session during this time'; end if;

  if exists(
    select 1 from public.bookings b where b.assigned_coach_user_id=v_coach
      and b.status='confirmed' and b.id<>v_booking.id
      and pg_catalog.tstzrange(b.start_at,b.end_at,'[)') && pg_catalog.tstzrange(v_slot.start_at,v_slot.end_at,'[)')
      and (b.branch is distinct from v_slot.branch
        or not private.coach_parallel_compatible(v_slot.branch,v_slot.session_label,b.session_label))
  ) then raise exception 'Coach has another type of overlapping session'; end if;

  if (
    select count(*) from public.bookings b where b.assigned_coach_user_id=v_coach
      and b.status='confirmed' and b.id<>v_booking.id
      and pg_catalog.tstzrange(b.start_at,b.end_at,'[)') && pg_catalog.tstzrange(v_slot.start_at,v_slot.end_at,'[)')
  ) >= private.coach_parallel_capacity(v_slot.branch,v_slot.session_label)
  then raise exception 'Coach has reached the limit for this hour'; end if;

  v_elig:=private.package_eligibility(v_member.id,v_slot.session_type);
  -- Temporary, limited operational exception: do not mark payments paid or waived.
  -- Only an authenticated active coach confirming their own assigned fitness booking,
  -- with a matching positive existing package balance, may proceed despite Payment Due.
  if not coalesce((v_elig->>'can_confirm_booking')::boolean,false) then
    if (
      coalesce(v_elig->>'blocking_reason','')='Payment Due'
      and v_slot.session_type='fitness'
      and coalesce((v_elig->>'can_check_in')::boolean,false)
      and v_booking.request_kind='custom'
      and v_booking.created_by=(select auth.uid())
      and v_booking.assigned_coach_user_id=(select auth.uid())
      and v_coach=(select auth.uid())
      and v_member.status='active' and v_member.membership_status='active'
      and not coalesce(v_member.is_demo,false)
      and exists(select 1 from public.profiles p join public.coaches c on c.user_id=p.id
        where p.id=(select auth.uid()) and p.role='coach' and c.is_active and not coalesce(c.is_demo,false)
          and private.coach_branch_allowed(c.id,v_member.branch))
      and exists(select 1 from public.member_package_cycles c
        where c.id=(v_elig->>'member_package_id')::uuid and c.member_id=v_member.id
          and c.status='active' and c.sessions_left>0
          and (c.expires_at is null or c.expires_at>now())
          and c.sessions_left=v_member.sessions_left
          and c.sessions_used=v_member.sessions_used
          and c.sessions_total=v_member.total_sessions)
    ) is not true then raise exception '%',coalesce(v_elig->>'blocking_reason','Package cannot confirm booking'); end if;
  end if;
  v_member_package:=(v_elig->>'member_package_id')::uuid;
  v_sessions_left:=coalesce((v_elig->>'sessions_left')::integer,0);

  select count(*) into v_future_confirmed from public.bookings
  where member_id=v_member.id and member_package_id=v_member_package and status='confirmed'
    and coalesce(start_at,requested_start_at)>=now() and id<>v_booking.id;
  if v_future_confirmed >= v_sessions_left then raise exception 'Not enough remaining package sessions for another confirmed future booking'; end if;

  update public.bookings set
    status='confirmed',slot_id=v_slot.id,assigned_coach_user_id=v_coach,start_at=v_slot.start_at,end_at=v_slot.end_at,
    member_package_id=v_member_package,session_label=coalesce(v_booking.session_label,v_slot.session_label)
  where id=v_booking.id;
  return jsonb_build_object('booking_id',v_booking.id,'status','confirmed','slot_id',v_slot.id,'member_package_id',v_member_package,'session_label',coalesce(v_booking.session_label,v_slot.session_label));
end; $function$;
