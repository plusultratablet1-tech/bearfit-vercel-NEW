-- Coach follow-ups are communication records, never payment or session mutations.
create table private.coach_payment_followups(
 id uuid primary key default gen_random_uuid(),
 coach_id uuid not null references public.coaches(id) on delete restrict,
 member_id uuid not null references public.members(id) on delete restrict,
 category text not null check(category in ('due','upcoming','renewal','verification','review')),
 note text not null default '' check(length(note)<=500),
 recorded_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now()
);
create unique index coach_payment_followup_once_daily on private.coach_payment_followups(coach_id,member_id,category,((created_at at time zone 'Asia/Manila')::date));
alter table private.coach_payment_followups enable row level security;
revoke all on private.coach_payment_followups from public,anon,authenticated;

create function private.coach_payment_reminder_rows() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c public.coaches%rowtype; d date:=(now() at time zone 'Asia/Manila')::date; result jsonb;
begin
 select co.* into c from public.coaches co join public.profiles p on p.id=co.user_id and p.role='coach' where co.user_id=(select auth.uid()) and co.is_active and not coalesce(co.is_demo,false);
 if not found then raise exception 'Active coach login required';end if;
 with scoped as (
  select m.id,m.member_code,m.full_name,m.branch,m.package_name,m.membership_status,m.sessions_left,m.payment_status
  from public.members m where not coalesce(m.is_demo,false) and exists(select 1 from private.coach_profile_scope(m.member_code) s where s.member_id=m.id and s.coach_id=c.id)
 ), facts as (
  select m.*,
   coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'label',p.label,'amount',p.amount_due,'due_date',(p.due_at at time zone 'Asia/Manila')::date) order by p.due_at nulls first,p.id) from public.coach_client_payables p where p.member_id=m.id and p.status='open' and p.amount_due>0),'[]'::jsonb) as payables,
   exists(select 1 from public.coach_client_payables p where p.member_id=m.id and p.status='open' and p.amount_due>0 and (p.due_at is null or (p.due_at at time zone 'Asia/Manila')::date<=d)) as due,
   (select min((p.due_at at time zone 'Asia/Manila')::date) from public.coach_client_payables p where p.member_id=m.id and p.status='open' and p.amount_due>0 and (p.due_at at time zone 'Asia/Manila')::date>d) as upcoming_date,
   (select count(*) from public.coach_payment_reports r where r.member_id=m.id and r.status='pending') as pending,
   exists(select 1 from public.payments p where p.member_id=m.id and lower(p.status)='paid') as verified,
   (lower(coalesce(m.membership_status,''))='active' and m.sessions_left between 0 and 2 and (select count(*) from public.member_package_cycles pc where pc.member_id=m.id and pc.status='active')=1 and exists(select 1 from public.member_package_cycles pc join public.members original on original.id=m.id where pc.member_id=m.id and pc.status='active' and (pc.sessions_total,pc.sessions_used,pc.sessions_left)=(original.total_sessions,original.sessions_used,original.sessions_left))) as renewal
  from scoped m
 ), classified as (
 select f.*,case when pending>0 then 'verification' when due then 'due' when upcoming_date is not null then 'upcoming' when renewal then 'renewal' when lower(coalesce(membership_status,''))='active' and (not verified or lower(coalesce(payment_status,'')) in ('pending','payment due','overdue','not recorded','')) then 'review' else 'clear' end as category from facts f
 ), rows as (
 select x.*,h.created_at last_followup,h.note last_note
 from classified x left join lateral(select f.created_at,f.note from private.coach_payment_followups f where f.coach_id=c.id and f.member_id=x.id and f.category=x.category order by f.created_at desc limit 1) h on true
 )
 select coalesce(jsonb_agg(jsonb_build_object('member_code',member_code,'member_name',full_name,'branch',branch,'package_name',package_name,'category',category,'payables',payables,'pending_reports',pending,'sessions_left',sessions_left,'renewal',renewal,'upcoming_date',upcoming_date,'last_followup',last_followup,'last_note',last_note,'followed_up_today',coalesce((last_followup at time zone 'Asia/Manila')::date=d,false),'needs_today',((category in ('due','renewal') or (category='upcoming' and upcoming_date<=d+7)) and not coalesce((last_followup at time zone 'Asia/Manila')::date=d,false))) order by case category when 'due' then 1 when 'upcoming' then 2 when 'renewal' then 3 when 'verification' then 4 when 'review' then 5 else 6 end,full_name),'[]'::jsonb) into result from rows;
 return jsonb_build_object('today',d,'clients',result);
end $$;
create function public.coach_payment_reminders() returns jsonb language sql stable security definer set search_path='' as $$ select private.coach_payment_reminder_rows() $$;
create function public.coach_log_payment_followup(p_member_code text,p_category text,p_note text default '') returns jsonb language plpgsql security definer set search_path='' as $$
declare s record; item jsonb;
begin
 select * into s from private.coach_profile_scope(p_member_code);
 if not found then raise exception 'Member not assigned to active coach';end if;
 if p_category is null or p_category not in ('due','upcoming','renewal','verification','review') then raise exception 'Invalid follow-up category';end if;
 if length(coalesce(p_note,''))>500 then raise exception 'Note must be 500 characters or less';end if;
 select x into item from jsonb_array_elements(private.coach_payment_reminder_rows()->'clients') x where upper(x->>'member_code')=upper(btrim(p_member_code));
 if item is null or item->>'category' is distinct from p_category then raise exception 'Reminder changed; refresh before recording';end if;
 insert into private.coach_payment_followups(coach_id,member_id,category,note,recorded_by) values(s.coach_id,s.member_id,p_category,btrim(coalesce(p_note,'')),(select auth.uid())) on conflict do nothing;
 return private.coach_payment_reminder_rows();
end $$;
create function public.admin_coach_payment_followups(p_limit int default 100) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin') then raise exception 'Admin login required';end if;
 return (select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc),'[]'::jsonb) from (select f.id,c.display_name coach_name,m.member_code,m.full_name member_name,m.branch,f.category,f.note,f.created_at from private.coach_payment_followups f join public.coaches c on c.id=f.coach_id join public.members m on m.id=f.member_id where not coalesce(c.is_demo,false) and not coalesce(m.is_demo,false) order by f.created_at desc limit least(500,greatest(1,coalesce(p_limit,100)))) q);
end $$;
revoke all on function private.coach_payment_reminder_rows() from public,anon,authenticated;
revoke all on function public.coach_payment_reminders(),public.coach_log_payment_followup(text,text,text),public.admin_coach_payment_followups(int) from public,anon;
grant execute on function public.coach_payment_reminders(),public.coach_log_payment_followup(text,text,text),public.admin_coach_payment_followups(int) to authenticated;
