-- Payment review is deferred only for active, consistent fitness balances.
create or replace function private.coach_request_payment_deferred(p_member_id uuid,p_service text,p_elig jsonb)
returns boolean language sql stable security definer set search_path='' as $$
select coalesce(p_service='fitness' and p_elig->>'blocking_reason'='Payment Due'
 and (p_elig->>'can_check_in')::boolean and exists(
 select 1 from public.members m join public.member_package_cycles c on c.member_id=m.id
 where m.id=p_member_id and c.id=(p_elig->>'member_package_id')::uuid
 and m.status='active' and m.membership_status='active' and not coalesce(m.is_demo,false)
 and c.status='active' and c.sessions_left>0 and (c.expires_at is null or c.expires_at>now())
 and c.sessions_left=m.sessions_left and c.sessions_total=m.total_sessions and c.sessions_used=m.sessions_used
 ),false);
$$;
revoke all on function private.coach_request_payment_deferred(uuid,text,jsonb) from public,anon,authenticated;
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

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bearfit-confirm-member:'||v_member.id::text,0));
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
      and (
        (v_booking.request_kind='custom' and v_booking.created_by=(select auth.uid()) and v_booking.assigned_coach_user_id=(select auth.uid()))
        or (v_booking.request_kind in ('slot','custom') and v_booking.created_by=v_member.user_id
            and coalesce(v_booking.assigned_coach_user_id,v_booking.requested_coach_user_id)=(select auth.uid()))
      )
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
CREATE OR REPLACE FUNCTION private.audit_booking_operational_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_kind text;
 v_old jsonb;v_new jsonb;
begin
 v_old:=jsonb_build_object('status',old.status,'start_at',old.start_at,'end_at',old.end_at,
       'coach_user_id',old.assigned_coach_user_id,'slot_id',old.slot_id,
       'branch',old.branch,'service',old.session_type,'session_label',old.session_label,
       'schedule_revision',old.final_schedule_revision);
 v_new:=jsonb_build_object('status',new.status,'start_at',new.start_at,'end_at',new.end_at,
       'coach_user_id',new.assigned_coach_user_id,'slot_id',new.slot_id,
       'branch',new.branch,'service',new.session_type,'session_label',new.session_label,
       'schedule_revision',new.final_schedule_revision);
 if new.status='cancelled' and old.status is distinct from new.status then
    v_kind:='cancelled';
 elsif new.status='confirmed' and new.final_schedule_revision<>old.final_schedule_revision then
    v_kind:=case when old.status='pending' and old.final_schedule_revision=0
               then 'confirmed' else 'schedule_changed' end;
 else return new; end if;
 insert into public.booking_operational_events
   (booking_id,member_id,event_type,previous_state,new_state,detail,actor_user_id)
 values(new.id,new.member_id,v_kind,v_old,v_new,
   case when v_kind='cancelled' then coalesce(nullif(btrim(new.cancel_reason),''),'Cancelled: contact Admin for details')
        when v_kind='schedule_changed' then 'Final schedule changed; fresh client confirmation required'
        else 'Your booking is confirmed; review the final date, time and coach' end,
   (select auth.uid()));
 return new;
end $function$;
CREATE OR REPLACE FUNCTION public.member_request_custom_session(p_session_label text, p_requested_start_at timestamp with time zone, p_requested_coach_user_id uuid DEFAULT NULL::uuid, p_duration_minutes integer DEFAULT 60)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_member public.members%rowtype; v_elig jsonb; v_id uuid; v_session_type text; v_coach uuid;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  v_session_type := private.session_label_category(p_session_label);
  if p_requested_start_at is null or p_requested_start_at < now()+interval '24 hours' or p_requested_start_at>now()+interval '90 days' then raise exception 'Choose a time at least 24 hours ahead, within 90 days; contact your coach for same-day sessions'; end if;
  if p_duration_minutes is null or p_duration_minutes not in (30,45,60,90,120) then raise exception 'Duration must be positive'; end if;
  select * into v_member from public.members where user_id=(select auth.uid());
  if not found then raise exception 'Member profile not found'; end if;
  select c.user_id into v_coach from public.coaches c join public.profiles p on p.id=c.user_id and p.role='coach'
  where c.is_active and not coalesce(c.is_demo,false) and private.coach_branch_allowed(c.id,v_member.branch)
    and (case when p_requested_coach_user_id is not null then c.user_id=p_requested_coach_user_id else lower(btrim(c.display_name))=lower(btrim(coalesce(v_member.coach_name,''))) end)
    and (p_session_label not in ('Strength & Conditioning','Cardio') or c.scheduling_specialization=(case when p_session_label='Cardio' then 'cardio' else 'strength_conditioning' end))
  order by c.id limit 1;
  if v_coach is null then raise exception 'Choose an active coach for your branch and training type'; end if;
  v_elig:=private.package_eligibility(v_member.id,v_session_type);
  if not coalesce((v_elig->>'can_request_booking')::boolean,false) and not private.coach_request_payment_deferred(v_member.id,v_session_type,v_elig) then raise exception '%',coalesce(v_elig->>'blocking_reason','Package is not eligible for booking'); end if;
  insert into public.bookings(
    member_id,request_kind,status,requested_coach_user_id,branch,session_type,session_label,
    requested_start_at,requested_duration_minutes,created_by
  ) values(
    v_member.id,'custom','pending',v_coach,v_member.branch,v_session_type,trim(p_session_label),
    p_requested_start_at,p_duration_minutes,(select auth.uid())
  ) returning id into v_id;
  return jsonb_build_object('booking_id',v_id,'status','pending','session_label',trim(p_session_label));
end; $function$;
CREATE OR REPLACE FUNCTION public.member_request_slot(p_slot_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_member public.members%rowtype;
  v_slot public.schedule_slots%rowtype;
  v_elig jsonb;
  v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  select * into v_member from public.members where user_id=(select auth.uid());
  if not found then raise exception 'Member profile not found'; end if;
  select * into v_slot from public.schedule_slots where id=p_slot_id for share;
  if not found or v_slot.status<>'open' then raise exception 'Slot is not available'; end if;
  if v_slot.start_at < now() + interval '24 hours' then raise exception 'Please contact your coach for sessions less than 24 hours away'; end if;
  if v_member.branch <> v_slot.branch then raise exception 'Members can only book at their assigned branch'; end if;
  v_elig := private.package_eligibility(v_member.id,v_slot.session_type);
  if not coalesce((v_elig->>'can_request_booking')::boolean,false) and not private.coach_request_payment_deferred(v_member.id,v_slot.session_type,v_elig) then raise exception '%',coalesce(v_elig->>'blocking_reason','Package is not eligible for booking'); end if;
  insert into public.bookings(
    member_id,slot_id,request_kind,status,requested_coach_user_id,branch,session_type,session_label,
    requested_start_at,requested_duration_minutes,created_by
  ) values(
    v_member.id,v_slot.id,'slot','pending',v_slot.coach_user_id,v_slot.branch,v_slot.session_type,v_slot.session_label,
    v_slot.start_at,greatest(1,extract(epoch from (v_slot.end_at-v_slot.start_at))/60)::integer,(select auth.uid())
  ) returning id into v_id;
  return jsonb_build_object('booking_id',v_id,'status','pending','session_label',v_slot.session_label);
end; $function$;
CREATE OR REPLACE FUNCTION public.member_package_eligibility(p_service_category text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_member_id uuid; v_elig jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
  select id into v_member_id from public.members where user_id=(select auth.uid());
  if v_member_id is null then raise exception 'Member profile not found'; end if;
  v_elig:=private.package_eligibility(v_member_id,p_service_category);
  if private.coach_request_payment_deferred(v_member_id,p_service_category,v_elig) then
    v_elig:=v_elig||jsonb_build_object('can_request_booking',true);
  end if;
  return v_elig;
end; $function$;
-- A coach may decide only a pending request specifically addressed or assigned to that coach.
create or replace function public.coach_decide_session_request(p_booking_id uuid,p_action text,p_new_start_at timestamptz default null,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_uid uuid:=(select auth.uid()); c public.coaches%rowtype; b public.bookings%rowtype; m public.members%rowtype;
 s public.schedule_slots%rowtype; v_start timestamptz; v_end timestamptz; v_elig jsonb; v_result jsonb;
begin
 if v_uid is null or not exists(select 1 from public.profiles where id=v_uid and role='coach') then raise exception 'Coach account required'; end if;
 select * into c from public.coaches where user_id=v_uid and is_active and not coalesce(is_demo,false);
 if not found then raise exception 'Active coach required'; end if;
 if p_action is null or p_action not in ('confirm','reschedule','decline') then raise exception 'Invalid request action'; end if;
 select * into b from public.bookings where id=p_booking_id for update;
 if not found or b.status<>'pending' or coalesce(b.assigned_coach_user_id,b.requested_coach_user_id) is distinct from v_uid or not private.coach_branch_allowed(c.id,b.branch)
 then raise exception 'Pending request is not assigned to you'; end if;
 select * into m from public.members where id=b.member_id;
 if not found or coalesce(m.is_demo,false) or m.branch is distinct from b.branch then raise exception 'Member branch or account is not eligible'; end if;
 if p_action='decline' then
   if length(btrim(coalesce(p_reason,''))) not between 5 and 300 then raise exception 'Enter a decline reason (5–300 characters)'; end if;
   perform public.coach_schedule_respond(b.id,'conflict',p_reason);
   update public.bookings set status='rejected',cancel_reason=btrim(p_reason) where id=b.id;
   return jsonb_build_object('booking_id',b.id,'status','rejected');
 end if;
 if m.status is distinct from 'active' or m.membership_status is distinct from 'active' then raise exception 'Member must have an active membership'; end if;
 if b.request_kind not in ('slot','custom') then raise exception 'Unsupported request type'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bearfit-confirm-member:'||m.id::text,0));
 if p_action='reschedule' then
   if p_new_start_at is null then raise exception 'Choose the revised date and time'; end if;
   v_start:=p_new_start_at;
   v_end:=v_start+make_interval(mins=>b.requested_duration_minutes);
 elsif b.slot_id is not null then
   select * into s from public.schedule_slots where id=b.slot_id for update;
   if not found or s.status<>'open' or s.coach_user_id is distinct from v_uid or s.branch is distinct from b.branch then raise exception 'Requested slot unavailable'; end if;
   v_start:=s.start_at; v_end:=s.end_at;
 else
   v_start:=b.requested_start_at; v_end:=v_start+make_interval(mins=>b.requested_duration_minutes);
 end if;
 if v_start is null or v_end is null or v_start<=now()+interval '5 minutes' or v_start>now()+interval '90 days' or v_end<=v_start then raise exception 'Choose a future time at least 5 minutes away, within 90 days'; end if;
 if b.session_type='fitness' then
   v_elig:=private.package_eligibility(m.id,'fitness');
   if not exists(select 1 from public.member_package_cycles pc where pc.id=(v_elig->>'member_package_id')::uuid and pc.member_id=m.id
     and pc.status='active' and pc.sessions_left>0 and pc.sessions_left=m.sessions_left and pc.sessions_used=m.sessions_used and pc.sessions_total=m.total_sessions
     and (pc.expires_at is null or pc.expires_at>=v_end)) then raise exception 'Package balance or validity needs reconciliation'; end if;
 end if;
 -- The member lock is held before the slot lock; the core applies coach capacity checks.
 if p_action='reschedule' then
   update public.bookings set slot_id=null,request_kind='custom',requested_start_at=v_start,start_at=v_start,end_at=v_end where id=b.id;
 end if;
 v_result:=private.confirm_booking_core(b.id,null,v_uid,true);
 if p_action='reschedule' then
   insert into public.booking_operational_events(booking_id,member_id,event_type,previous_state,new_state,detail,actor_user_id)
   values(b.id,m.id,'schedule_changed',jsonb_build_object('requested_start_at',b.requested_start_at,'slot_id',b.slot_id),jsonb_build_object('start_at',v_start,'end_at',v_end,'coach_user_id',v_uid),
     'Coach revised the requested time; member must acknowledge the final schedule',v_uid);
 end if;
 return v_result;
end $$;
revoke all on function public.coach_decide_session_request(uuid,text,timestamptz,text) from public,anon;
grant execute on function public.coach_decide_session_request(uuid,text,timestamptz,text) to authenticated;
