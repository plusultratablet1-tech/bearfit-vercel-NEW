-- Independent beta QA records, never write to operational tables.
create table private.coach_beta_settings(
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default true,
 started_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id)
);
insert into private.coach_beta_settings(singleton) values(true);
create table private.coach_beta_tasks(
 task_id text primary key, group_name text not null, label text not null, target_path text not null, sort_order int not null unique
);
insert into private.coach_beta_tasks values
 ('login','Account & Navigation','Log in using your coach account','/coach',1),
 ('profile','Account & Navigation','Verify your coach name, branch and profile','/coach/profile',2),
 ('nav','Account & Navigation','Check Home, Schedule, Clients, Payments and Profile tabs','/coach',3),
 ('roster','Client Management','Verify all assigned clients','/coach/clients',4),
 ('search','Client Management','Search a client by name or member ID','/coach/clients',5),
 ('profiledetail','Client Management','Open View Client and review the full profile','/coach/clients',6),
 ('balance','Client Management','Cross-check package totals, used and remaining sessions','/coach/clients',7),
 ('history','Client Management','Verify recorded training history','/coach/clients',8),
 ('notes','Client Management','Save a legitimate training note and verify it persists','/coach/clients',9),
 ('book','Scheduling','Book an agreed training session for an assigned client','/coach/schedule',10),
 ('request','Scheduling','Confirm an actual client-submitted session request','/coach/schedule',11),
 ('reschedule','Scheduling','Reschedule an agreed session with client consent','/coach/schedule',12),
 ('calendar','Scheduling','Verify the booking appears in calendar and client portal','/coach/schedule',13),
 ('swipe','Scheduling','Swipe between multiple scheduled clients on Home','/coach',14),
 ('clockin','GPS & Session Completion','Clock in using GPS at the assigned gym','/coach/schedule',15),
 ('arrival','GPS & Session Completion','Have the client tap I’m Here at the gym','/coach/schedule',16),
 ('verify','GPS & Session Completion','Verify the client’s GPS check-in appears in Schedule','/coach/schedule',17),
 ('complete','GPS & Session Completion','Complete an actual conducted training session','/coach/schedule',18),
 ('deduct','GPS & Session Completion','Verify exactly one session was deducted','/coach/clients',19),
 ('duplicate','GPS & Session Completion','Verify the completed session cannot be deducted again','/coach/schedule',20),
 ('clockout','GPS & Session Completion','Clock out using GPS','/coach/schedule',21),
 ('payment','Payments & Records','Review assigned clients’ payment status','/coach/payments',22),
 ('discrepancy','Payments & Records','Report incorrect or missing package or payment records','/coach/clients',23),
 ('renewal','Payments & Records','Check the Renewal Soon filter','/coach/clients',24),
 ('reminders','Payments & Records','Check available scheduling and renewal reminders','/coach',25),
 ('qr','Payments & Records','Verify Scan QR is replaced by Clients','/coach/clients',26);
create table private.coach_beta_results(
 coach_id uuid not null references public.coaches(id) on delete restrict,
 task_id text not null references private.coach_beta_tasks(task_id),
 status text not null check(status in ('passed','failed','not_tested','not_applicable')),
 feedback text not null default '' check(length(feedback)<=2000),
 screenshot bytea check(octet_length(screenshot)<=250000),
 updated_at timestamptz not null default now(),
 updated_by uuid not null references auth.users(id) on delete restrict,
 primary key(coach_id,task_id),
 check(status not in ('failed','not_applicable') or length(btrim(feedback))>=5)
);
alter table private.coach_beta_settings enable row level security;
alter table private.coach_beta_tasks enable row level security;
alter table private.coach_beta_results enable row level security;
revoke all on private.coach_beta_settings,private.coach_beta_tasks,private.coach_beta_results from public,anon,authenticated;
create function private.beta_coach_id() returns uuid language sql stable security definer set search_path='' as $$
 select c.id from public.coaches c join public.profiles p on p.id=c.user_id and p.role='coach'
 where c.user_id=(select auth.uid()) and c.is_active and not coalesce(c.is_demo,false) limit 1
$$;
create function private.beta_is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin')
$$;
create function private.beta_evidence(p_coach_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
 'gps_in',(select count(*) from public.coach_gps_attendance_audit a where a.coach_id=c.id and a.action='in' and a.verified_at>=s.started_at),
 'gps_out',(select count(*) from public.coach_gps_attendance_audit a where a.coach_id=c.id and a.action='out' and a.verified_at>=s.started_at),
 'arrivals',(select count(*) from public.member_training_arrivals a join public.bookings b on b.id=a.booking_id and b.member_id=a.member_id and b.final_schedule_revision=a.final_schedule_revision join public.members m on m.id=b.member_id where b.assigned_coach_user_id=c.user_id and not coalesce(m.is_demo,false) and a.checked_in_at>=s.started_at),
 'completed',(select count(distinct b.id) from public.bookings b join public.session_logs l on l.booking_id=b.id and l.member_id=b.member_id join public.members m on m.id=b.member_id where b.assigned_coach_user_id=c.user_id and b.status='completed' and not coalesce(m.is_demo,false) and l.trained_at>=s.started_at))
 from public.coaches c cross join private.coach_beta_settings s where c.id=p_coach_id
$$;
create function private.beta_results(p_coach_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('task_id',r.task_id,'status',r.status,'feedback',r.feedback,'has_screenshot',r.screenshot is not null,'updated_at',r.updated_at) order by t.sort_order),'[]'::jsonb)
 from private.coach_beta_results r join private.coach_beta_tasks t using(task_id) where r.coach_id=p_coach_id
$$;
create function private.beta_tasks() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t) order by t.sort_order),'[]'::jsonb) from private.coach_beta_tasks t
$$;
revoke all on function private.beta_coach_id(),private.beta_is_admin(),private.beta_evidence(uuid),private.beta_results(uuid),private.beta_tasks() from public,anon,authenticated;

create function public.coach_beta_overview() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c uuid:=private.beta_coach_id(); s private.coach_beta_settings%rowtype;
begin
 if c is null then raise exception 'Active coach login required';end if;
 select * into s from private.coach_beta_settings where singleton;
 return jsonb_build_object('enabled',s.enabled,'started_at',s.started_at,'tasks',private.beta_tasks(),'results',private.beta_results(c),'evidence',private.beta_evidence(c));
end $$;
create function public.coach_beta_save(p_task_id text,p_status text,p_feedback text,p_screenshot_base64 text default null,p_remove_screenshot boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare c uuid:=private.beta_coach_id(); s boolean; img bytea; r private.coach_beta_results%rowtype;
begin
 if c is null then raise exception 'Active coach login required';end if;
 select enabled into s from private.coach_beta_settings where singleton for share;
 if s is distinct from true then raise exception 'Beta testing is disabled';end if;
 if p_task_id is null or not exists(select 1 from private.coach_beta_tasks where task_id=p_task_id) then raise exception 'Unknown test task';end if;
 if p_status is null or p_status not in ('passed','failed','not_tested','not_applicable') then raise exception 'Invalid test status';end if;
 if length(coalesce(p_feedback,''))>2000 or (p_status in ('failed','not_applicable') and length(btrim(coalesce(p_feedback,'')))<5) then raise exception 'Enter a brief reason (5–2000 characters) for failed or not applicable';end if;
 if p_screenshot_base64 is not null then
  if length(p_screenshot_base64)>333336 then raise exception 'Screenshot too large';end if;
  img:=decode(p_screenshot_base64,'base64');
  if octet_length(img)>250000 or substring(img from 1 for 3)<>decode('ffd8ff','hex') or substring(img from octet_length(img)-1 for 2)<>decode('ffd9','hex') then raise exception 'Use a valid JPEG screenshot';end if;
 end if;
 insert into private.coach_beta_results(coach_id,task_id,status,feedback,screenshot,updated_by)
 values(c,p_task_id,p_status,btrim(coalesce(p_feedback,'')),img,(select auth.uid()))
 on conflict(coach_id,task_id) do update set status=excluded.status,feedback=excluded.feedback,screenshot=case when p_remove_screenshot then null when img is not null then img else private.coach_beta_results.screenshot end,updated_at=now(),updated_by=excluded.updated_by returning * into r;
 return jsonb_build_object('task_id',r.task_id,'status',r.status,'feedback',r.feedback,'has_screenshot',r.screenshot is not null,'updated_at',r.updated_at);
end $$;
create function public.admin_beta_overview() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s private.coach_beta_settings%rowtype; cs jsonb;
begin
 if not private.beta_is_admin() then raise exception 'Admin login required';end if;
 select * into s from private.coach_beta_settings where singleton;
 select coalesce(jsonb_agg(jsonb_build_object('coach_id',c.id,'name',c.display_name,'branch',c.branch,'active',c.is_active,'results',private.beta_results(c.id),'evidence',private.beta_evidence(c.id)) order by c.display_name),'[]'::jsonb) into cs
 from public.coaches c where not coalesce(c.is_demo,false) and c.user_id is not null;
 return jsonb_build_object('enabled',s.enabled,'started_at',s.started_at,'tasks',private.beta_tasks(),'coaches',cs);
end $$;
create function public.admin_beta_set_enabled(p_enabled boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not private.beta_is_admin() then raise exception 'Admin login required';end if;
 if p_enabled is null then raise exception 'Choose enabled or disabled';end if;
 update private.coach_beta_settings set enabled=p_enabled,updated_at=now(),updated_by=(select auth.uid()) where singleton;
 return p_enabled;
end $$;
create function public.beta_screenshot(p_task_id text,p_coach_id uuid default null) returns text language plpgsql stable security definer set search_path='' as $$
declare c uuid; img bytea;
begin
 if private.beta_is_admin() then c:=p_coach_id;else c:=private.beta_coach_id();if c is null or (p_coach_id is not null and p_coach_id<>c) then raise exception 'Access denied';end if;end if;
 select screenshot into img from private.coach_beta_results where coach_id=c and task_id=p_task_id;
 return encode(img,'base64');
end $$;
revoke all on function public.coach_beta_overview(),public.coach_beta_save(text,text,text,text,boolean),public.admin_beta_overview(),public.admin_beta_set_enabled(boolean),public.beta_screenshot(text,uuid) from public,anon;
grant execute on function public.coach_beta_overview(),public.coach_beta_save(text,text,text,text,boolean),public.admin_beta_overview(),public.admin_beta_set_enabled(boolean),public.beta_screenshot(text,uuid) to authenticated;
