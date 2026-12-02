-- Payroll review workspace. All monetary inputs are explicit admin entries.
-- Final locking/payment remains unavailable pending confirmation of pay and deduction rules.
create table private.payroll_basic_pay_revisions (
 id uuid primary key default gen_random_uuid(),
 cutoff_id uuid not null references public.coach_payroll_cutoffs(id) on delete restrict,
 amount numeric(12,2) not null check(amount>=0 and amount<=1000000),
 reason text not null check(length(btrim(reason)) between 10 and 500),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default clock_timestamp()
);
create index payroll_basic_pay_latest on private.payroll_basic_pay_revisions(cutoff_id,created_at desc,id desc);
alter table private.payroll_basic_pay_revisions enable row level security;
revoke all on private.payroll_basic_pay_revisions from public,anon,authenticated;
create function private.payroll_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')
$$;
create function private.payroll_coach() returns uuid language sql stable security definer set search_path='' as $$
 select c.id from public.coaches c join public.profiles p on p.id=c.user_id and p.role='coach' where c.user_id=(select auth.uid()) and c.is_active and not coalesce(c.is_demo,false) limit 1
$$;
create function private.payroll_period_end(p_start date) returns date language plpgsql immutable set search_path='' as $$
begin
 if p_start is null or extract(day from p_start) not in (1,16) or p_start<'2020-01-01'::date or p_start>'2100-01-01'::date then raise exception 'Select the first or sixteenth day of a month';end if;
 return case when extract(day from p_start)=1 then p_start+14 else (date_trunc('month',p_start::timestamp)+interval '1 month - 1 day')::date end;
end $$;
create function private.payroll_summary(p_coach_id uuid,p_start date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e date:=private.payroll_period_end(p_start); c public.coaches%rowtype; k public.coach_payroll_cutoffs%rowtype; base numeric; con numeric; adj numeric; pend int; app int; rej int; punches jsonb; sessions jsonb; adjustments jsonb; rate numeric; rate_date date; days int; open_shifts int;
begin
 select * into c from public.coaches where id=p_coach_id and not coalesce(is_demo,false);
 if not found then raise exception 'Coach not found';end if;
 select * into k from public.coach_payroll_cutoffs where coach_id=c.id and period_start=p_start;
 select amount into base from private.payroll_basic_pay_revisions where cutoff_id=k.id order by created_at desc,id desc limit 1;
 select per_conduction_rate,effective_from into rate,rate_date from public.coach_rate_history where coach_id=c.id and effective_from<=p_start order by effective_from desc limit 1;
 select count(*) filter(where d.status='pending'),count(*) filter(where d.status='approved'),count(*) filter(where d.status='rejected'),coalesce(sum(d.rate_snapshot) filter(where d.status='approved'),0),
 coalesce(jsonb_agg(jsonb_build_object('id',d.id,'date',d.session_date,'branch',d.branch,'status',d.status,'rate',d.rate_snapshot,'reason',d.review_reason,'eligible_rate',(select h.per_conduction_rate from public.coach_rate_history h where h.coach_id=d.coach_id and h.effective_from<=d.session_date order by h.effective_from desc limit 1),'member_code',m.member_code) order by d.session_date desc,d.id),'[]'::jsonb)
 into pend,app,rej,con,sessions
 from public.coach_conductions d join public.members m on m.id=d.member_id where d.coach_id=c.id and d.session_date between p_start and e and not coalesce(m.is_demo,false);
 select count(distinct (s.clock_in_at at time zone 'Asia/Manila')::date) filter(where s.clock_out_at is not null),count(*) filter(where s.clock_out_at is null),
 coalesce(jsonb_agg(jsonb_build_object('id',s.id,'branch',s.branch,'in',s.clock_in_at,'out',s.clock_out_at,'correction_reason',s.correction_reason,'gps_in',exists(select 1 from public.coach_gps_attendance_audit a where a.coach_id=s.coach_id and a.work_shift_id=s.work_shift_id and a.action='in' and abs(extract(epoch from (a.verified_at-s.clock_in_at)))<=120),'gps_out',exists(select 1 from public.coach_gps_attendance_audit a where a.coach_id=s.coach_id and a.work_shift_id=s.work_shift_id and a.action='out' and abs(extract(epoch from (a.verified_at-s.clock_out_at)))<=120)) order by s.clock_in_at desc),'[]'::jsonb)
 into days,open_shifts,punches from public.coach_shifts s where s.coach_id=c.id and (s.clock_in_at at time zone 'Asia/Manila')::date between p_start and e;
 select coalesce(sum(amount),0),coalesce(jsonb_agg(jsonb_build_object('id',id,'amount',amount,'reason',reason,'created_at',created_at) order by created_at),'[]'::jsonb) into adj,adjustments from public.coach_payroll_adjustments where cutoff_id=k.id;
 return jsonb_build_object('coach_id',c.id,'name',c.display_name,'branch',c.branch,'active',c.is_active,'period_start',p_start,'period_end',e,'cutoff_id',k.id,'status',coalesce(k.status,'not_started'),'basic_pay',base,'rate_at_start',rate,'rate_date',rate_date,'approved_count',app,'pending_count',pend,'rejected_count',rej,'conduction_pay',con,'adjustments_total',adj,'gross_draft',case when base is null then null else base+con+adj end,'completed_attendance_days',days,'open_shifts',open_shifts,'attendance',punches,'conductions',sessions,'adjustments',adjustments);
end $$;
create function public.admin_payroll_workspace(p_start date) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.payroll_admin() then raise exception 'Admin login required';end if;
 perform private.payroll_period_end(p_start);
 return (select coalesce(jsonb_agg(private.payroll_summary(c.id,p_start) order by c.display_name),'[]'::jsonb) from public.coaches c where not coalesce(c.is_demo,false) and (c.is_active or exists(select 1 from public.coach_payroll_cutoffs k where k.coach_id=c.id and k.period_start=p_start)));
end $$;
create function public.coach_my_earnings(p_start date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c uuid:=private.payroll_coach();
begin
 if c is null then raise exception 'Active coach login required';end if;
 return private.payroll_summary(c,p_start);
end $$;
create function private.payroll_open_cutoff(p_coach_id uuid,p_start date) returns uuid language plpgsql security definer set search_path='' as $$
declare e date:=private.payroll_period_end(p_start); k public.coach_payroll_cutoffs%rowtype;
begin
 if not private.payroll_admin() then raise exception 'Admin login required';end if;
 if not exists(select 1 from public.coaches where id=p_coach_id and not coalesce(is_demo,false) and user_id is not null) then raise exception 'Linked real coach required';end if;
 insert into public.coach_payroll_cutoffs(coach_id,period_start,period_end) values(p_coach_id,p_start,e) on conflict(coach_id,period_start) do nothing;
 select * into k from public.coach_payroll_cutoffs where coach_id=p_coach_id and period_start=p_start for update;
 if k.status<>'open' then raise exception 'Reopen the draft before editing; approved or locked records cannot be changed';end if;
 return k.id;
end $$;
create function public.admin_payroll_basic_pay(p_coach_id uuid,p_start date,p_amount numeric,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare k uuid;
begin
 if not private.payroll_admin() then raise exception 'Admin login required';end if;
 if p_amount is null or p_amount<0 or p_amount>1000000 or p_amount<>round(p_amount,2) or length(btrim(coalesce(p_reason,''))) not between 10 and 500 then raise exception 'Enter a verified cutoff basic pay and a reason of 10–500 characters';end if;
 k:=private.payroll_open_cutoff(p_coach_id,p_start);
 insert into private.payroll_basic_pay_revisions(cutoff_id,amount,reason,created_by) values(k,p_amount,btrim(p_reason),(select auth.uid()));
 return private.payroll_summary(p_coach_id,p_start);
end $$;
create function public.admin_payroll_add_adjustment(p_coach_id uuid,p_start date,p_amount numeric,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare k uuid;
begin
 if not private.payroll_admin() then raise exception 'Admin login required';end if;
 if p_amount is null or p_amount=0 or abs(p_amount)>1000000 or p_amount<>round(p_amount,2) or length(btrim(coalesce(p_reason,''))) not between 10 and 500 then raise exception 'Enter a nonzero adjustment and documented reason (10–500 characters)';end if;
 k:=private.payroll_open_cutoff(p_coach_id,p_start);
 insert into public.coach_payroll_adjustments(cutoff_id,amount,reason,created_by) values(k,p_amount,btrim(p_reason),(select auth.uid()));
 return private.payroll_summary(p_coach_id,p_start);
end $$;
create function public.admin_payroll_review_conduction(p_id uuid,p_action text,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.coach_conductions%rowtype; h public.coach_rate_history%rowtype; k public.coach_payroll_cutoffs%rowtype; p_start date;
begin
 if not private.payroll_admin() then raise exception 'Admin login required';end if;
 select * into d from public.coach_conductions where id=p_id for update;
 if not found or d.status<>'pending' or not exists(select 1 from public.coaches c where c.id=d.coach_id and not coalesce(c.is_demo,false)) or not exists(select 1 from public.members m where m.id=d.member_id and not coalesce(m.is_demo,false)) then raise exception 'Real pending conduction required';end if;
 p_start:=date_trunc('month',d.session_date)::date+case when extract(day from d.session_date)>=16 then 15 else 0 end;
 select * into k from public.coach_payroll_cutoffs where coach_id=d.coach_id and period_start=p_start for update;
 if found and k.status<>'open' then raise exception 'Reopen the cutoff before reviewing conductions';end if;
 if p_action='approve' then
  if d.booking_id is null or not exists(select 1 from public.bookings b join public.coaches c on c.id=d.coach_id join public.member_training_arrivals a on a.booking_id=b.id and a.member_id=b.member_id and a.final_schedule_revision=b.final_schedule_revision where b.id=d.booking_id and b.status='completed' and b.assigned_coach_user_id=c.user_id and b.member_id=d.member_id) then raise exception 'Verified completed booking with client arrival required; historical exceptions require separate reconciliation';end if;
  select * into h from public.coach_rate_history where coach_id=d.coach_id and effective_from<=d.session_date order by effective_from desc limit 1;
  if not found then raise exception 'No rate effective on this session date';end if;
  update public.coach_conductions set status='approved',approved_by=(select auth.uid()),approved_at=now(),rate_history_id=h.id,rate_snapshot=h.per_conduction_rate,updated_at=now() where id=d.id;
 elsif p_action='reject' then
  if length(btrim(coalesce(p_reason,''))) not between 10 and 500 then raise exception 'Enter a documented rejection reason';end if;
  update public.coach_conductions set status='rejected',review_reason=btrim(p_reason),updated_at=now() where id=d.id;
 else raise exception 'Invalid review action';end if;
 return private.payroll_summary(d.coach_id,p_start);
end $$;
create function public.admin_payroll_review_status(p_coach_id uuid,p_start date,p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
declare k public.coach_payroll_cutoffs%rowtype; v jsonb;
begin
 if not private.payroll_admin() then raise exception 'Admin login required';end if;
 select * into k from public.coach_payroll_cutoffs where coach_id=p_coach_id and period_start=p_start for update;
 if not found then raise exception 'Create a draft by recording verified basic pay first';end if;
 if p_action='submit' and k.status='open' then
  v:=private.payroll_summary(p_coach_id,p_start);
  if v->>'basic_pay' is null or (v->>'pending_count')::int<>0 or (v->>'open_shifts')::int<>0 then raise exception 'Resolve missing basic pay, pending conductions and open shifts before submitting';end if;
  if k.period_end>=(now() at time zone 'Asia/Manila')::date then raise exception 'Wait until this cutoff ends before submitting';end if;
  update public.coach_payroll_cutoffs set status='for_review' where id=k.id;
 elsif p_action='reopen' and k.status='for_review' then update public.coach_payroll_cutoffs set status='open' where id=k.id;
 else raise exception 'Invalid review transition. Final approval and locking require approved payroll rules.';end if;
 return private.payroll_summary(p_coach_id,p_start);
end $$;
revoke all on function private.payroll_admin(),private.payroll_coach(),private.payroll_period_end(date),private.payroll_summary(uuid,date),private.payroll_open_cutoff(uuid,date) from public,anon,authenticated;
revoke all on function public.admin_payroll_workspace(date),public.coach_my_earnings(date),public.admin_payroll_basic_pay(uuid,date,numeric,text),public.admin_payroll_add_adjustment(uuid,date,numeric,text),public.admin_payroll_review_conduction(uuid,text,text),public.admin_payroll_review_status(uuid,date,text) from public,anon;
grant execute on function public.admin_payroll_workspace(date),public.coach_my_earnings(date),public.admin_payroll_basic_pay(uuid,date,numeric,text),public.admin_payroll_add_adjustment(uuid,date,numeric,text),public.admin_payroll_review_conduction(uuid,text,text),public.admin_payroll_review_status(uuid,date,text) to authenticated;
