-- A profile may only be opened by an active coach with the same branch and
-- assignment evidence as the existing client roster. No contact or medical data is returned.
create or replace function private.coach_profile_scope(p_member_code text)
returns table(member_id uuid,coach_id uuid) language sql stable security definer set search_path='' as $$
 select m.id,c.id from public.members m
 join public.coaches c on c.user_id=(select auth.uid()) and c.is_active and not coalesce(c.is_demo,false)
 join public.profiles p on p.id=c.user_id and p.role='coach'
 where upper(m.member_code)=upper(btrim(p_member_code)) and not coalesce(m.is_demo,false)
 and private.coach_branch_allowed(c.id,m.branch)
 and (lower(btrim(coalesce(m.coach_name,'')))=lower(btrim(c.display_name))
 or exists(select 1 from public.coach_historical_session_links h join public.session_logs l on l.id=h.session_log_id where h.coach_id=c.id and l.member_id=m.id)
 or exists(select 1 from public.bookings b where b.member_id=m.id and b.branch=m.branch and b.assigned_coach_user_id=c.user_id and b.start_at>now()-interval '45 days'));
$$;
revoke all on function private.coach_profile_scope(text) from public,anon,authenticated;

create table private.coach_client_training_notes(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.members(id) on delete restrict,
 coach_id uuid not null references public.coaches(id) on delete restrict,
 author_user_id uuid not null references auth.users(id) on delete restrict,
 note text not null check(length(btrim(note)) between 1 and 2000),
 created_at timestamptz not null default now()
);
alter table private.coach_client_training_notes enable row level security;
revoke all on table private.coach_client_training_notes from public,anon,authenticated;
create index coach_client_notes_lookup_idx on private.coach_client_training_notes(coach_id,member_id,created_at desc);

create or replace function public.coach_client_profile(p_member_code text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_scope record; m public.members%rowtype; c public.coaches%rowtype;
 v_packages jsonb; v_history jsonb; v_bookings jsonb; v_notes jsonb;
 v_payment jsonb;
begin
 select * into v_scope from private.coach_profile_scope(p_member_code);
 if not found then raise exception 'Client unavailable for this coach';end if;
 select * into m from public.members where id=v_scope.member_id;
 select * into c from public.coaches where id=v_scope.coach_id;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_packages
 from (select pc.id,d.name as package_name,d.code as package_code,d.service_category,pc.status,pc.sessions_total,pc.sessions_used,pc.sessions_left,pc.starts_at,pc.expires_at,pc.created_at
 from public.member_package_cycles pc join public.package_definitions d on d.id=pc.package_id
 where pc.member_id=m.id order by pc.created_at desc limit 100) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.session_date desc,x.trained_at desc nulls last),'[]'::jsonb) into v_history
 from (
  select l.id::text id,(l.trained_at at time zone 'Asia/Manila')::date session_date,l.trained_at,l.session_label,l.sessions_left_after,'session_log'::text source
  from public.session_logs l where l.member_id=m.id and (
    exists(select 1 from public.coach_historical_session_links h where h.session_log_id=l.id and h.coach_id=c.id)
    or exists(select 1 from public.coach_conductions cd where cd.session_log_id=l.id and cd.coach_id=c.id)
    or exists(select 1 from public.bookings b where b.id=l.booking_id and b.member_id=m.id and b.assigned_coach_user_id=c.user_id and b.branch=m.branch))
  union all
  select 'owner-'||h.session_date::text,h.session_date,null::timestamptz,null::text,null::integer,'owner_reported'::text
  from public.coach_owner_reported_session_dates h where h.member_id=m.id and h.coach_id=c.id
  and not exists(select 1 from public.session_logs l where l.member_id=m.id and (l.trained_at at time zone 'Asia/Manila')::date=h.session_date
   and (exists(select 1 from public.coach_historical_session_links hl where hl.session_log_id=l.id and hl.coach_id=c.id)
   or exists(select 1 from public.coach_conductions cd where cd.session_log_id=l.id and cd.coach_id=c.id)
   or exists(select 1 from public.bookings b where b.id=l.booking_id and b.member_id=m.id and b.assigned_coach_user_id=c.user_id and b.branch=m.branch)))
  order by session_date desc,trained_at desc nulls last limit 500
 ) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.scheduled_at desc),'[]'::jsonb) into v_bookings
 from (select b.id,b.status,b.branch,b.session_label,b.session_type,coalesce(b.start_at,b.requested_start_at) scheduled_at,b.end_at,b.no_show_charged,
  (select max(a.checked_in_at) from public.member_training_arrivals a where a.booking_id=b.id and a.member_id=m.id and a.final_schedule_revision=b.final_schedule_revision) checked_in_at
  from public.bookings b where b.member_id=m.id and b.branch=m.branch and coalesce(b.assigned_coach_user_id,b.requested_coach_user_id)=c.user_id
  order by (b.status in ('pending','confirmed') and coalesce(b.start_at,b.requested_start_at)>=now()) desc,coalesce(b.start_at,b.requested_start_at) desc limit 500) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_notes
 from (select n.id,n.note,n.created_at from private.coach_client_training_notes n where n.coach_id=c.id and n.member_id=m.id order by n.created_at desc limit 200) x;
 select jsonb_build_object('status',coalesce(m.payment_status,'Not recorded'),
 'has_verified_payment',exists(select 1 from public.payments p where p.member_id=m.id and lower(p.status)='paid'),
 'verified_total',(select coalesce(sum(p.amount),0) from public.payments p where p.member_id=m.id and lower(p.status)='paid'),
 'open_payable',(select coalesce(sum(a.amount_due),0) from public.coach_client_payables a where a.member_id=m.id and a.status='open'),
 'payable_count',(select count(*) from public.coach_client_payables a where a.member_id=m.id and a.status='open')) into v_payment;
 return jsonb_build_object('member',jsonb_build_object('name',m.full_name,'code',m.member_code,'branch',m.branch,'package_name',m.package_name,'membership_status',m.membership_status,'status',m.status,'joined_at',m.join_date,'assigned_coach',m.coach_name,'total_sessions',m.total_sessions,'sessions_used',m.sessions_used,'sessions_left',m.sessions_left),
 'packages',v_packages,'history',v_history,'bookings',v_bookings,'notes',v_notes,'payment',v_payment);
end $$;

create or replace function public.coach_add_client_training_note(p_member_code text,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_scope record; n private.coach_client_training_notes%rowtype;
begin
 select * into v_scope from private.coach_profile_scope(p_member_code);
 if not found then raise exception 'Client unavailable for this coach';end if;
 if p_note is null or length(btrim(p_note)) not between 1 and 2000 then raise exception 'Enter a training note of 1–2000 characters';end if;
 insert into private.coach_client_training_notes(member_id,coach_id,author_user_id,note)
 values(v_scope.member_id,v_scope.coach_id,(select auth.uid()),btrim(p_note)) returning * into n;
 return jsonb_build_object('id',n.id,'note',n.note,'created_at',n.created_at);
end $$;
revoke all on function public.coach_client_profile(text) from public,anon;
revoke all on function public.coach_add_client_training_note(text,text) from public,anon;
grant execute on function public.coach_client_profile(text) to authenticated;
grant execute on function public.coach_add_client_training_note(text,text) to authenticated;
