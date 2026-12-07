-- Isolated member QA pilot; never changes memberships, packages, bookings or payments.
create table private.member_beta_enrollment (
 member_id uuid not null references public.members(id) on delete restrict,
 user_id uuid not null references auth.users(id) on delete restrict,
 enabled boolean not null default true,
 enrolled_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 updated_by uuid not null references auth.users(id),
 primary key(member_id,user_id)
);
create table private.member_beta_results (
 member_id uuid not null,
 user_id uuid not null,
 task_id text not null check(task_id in ('login','navigation','profile','balance','history','calendar','request','confirmation','arrival','completion','payment','policy')),
 status text not null check(status in ('passed','failed','not_tested','not_applicable')),
 feedback text not null default '' check(length(feedback)<=2000),
 screenshot bytea check(octet_length(screenshot)<=250000),
 updated_at timestamptz not null default now(),
 primary key(member_id,user_id,task_id),
 foreign key(member_id,user_id) references private.member_beta_enrollment(member_id,user_id) on delete restrict,
 check(status not in ('failed','not_applicable') or length(btrim(feedback))>=5)
);
alter table private.member_beta_enrollment enable row level security;
alter table private.member_beta_results enable row level security;
revoke all on private.member_beta_enrollment,private.member_beta_results from public,anon,authenticated;

create function private.member_beta_identity() returns uuid language sql stable security definer set search_path='' as $$
 select m.id from public.members m join public.profiles p on p.id=m.user_id and p.member_id=m.id
 where p.id=(select auth.uid()) and p.role='member' and not coalesce(m.is_demo,false)
$$;
create function private.member_beta_is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=(select auth.uid()) and role='admin')
$$;
create function private.member_beta_result_list(p_member uuid,p_user uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('task_id',r.task_id,'status',r.status,'feedback',r.feedback,'has_screenshot',r.screenshot is not null,'updated_at',r.updated_at) order by r.task_id),'[]'::jsonb)
 from private.member_beta_results r where r.member_id=p_member and r.user_id=p_user
$$;
revoke all on function private.member_beta_identity(),private.member_beta_is_admin(),private.member_beta_result_list(uuid,uuid) from public,anon,authenticated;

create function public.member_beta_overview() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m uuid:=private.member_beta_identity(); u uuid:=(select auth.uid()); active boolean;
begin
 if m is null then return jsonb_build_object('enabled',false,'results','[]'::jsonb); end if;
 select enabled into active from private.member_beta_enrollment where member_id=m and user_id=u;
 if active is distinct from true then return jsonb_build_object('enabled',false,'results','[]'::jsonb); end if;
 return jsonb_build_object('enabled',true,'results',private.member_beta_result_list(m,u));
end $$;
create function public.member_beta_save(p_task_id text,p_status text,p_feedback text,p_screenshot_base64 text default null,p_remove_screenshot boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare m uuid:=private.member_beta_identity(); u uuid:=(select auth.uid()); active boolean; img bytea; r private.member_beta_results%rowtype;
begin
 if m is null then raise exception 'Member login required'; end if;
 select enabled into active from private.member_beta_enrollment where member_id=m and user_id=u for share;
 if active is distinct from true then raise exception 'You are not currently enrolled in beta testing'; end if;
 if p_task_id is null or p_task_id not in ('login','navigation','profile','balance','history','calendar','request','confirmation','arrival','completion','payment','policy') then raise exception 'Unknown test task'; end if;
 if p_status is null or p_status not in ('passed','failed','not_tested','not_applicable') then raise exception 'Invalid test status'; end if;
 if length(coalesce(p_feedback,''))>2000 or (p_status in ('failed','not_applicable') and length(btrim(coalesce(p_feedback,'')))<5) then raise exception 'Enter a brief explanation (5–2000 characters)'; end if;
 if p_screenshot_base64 is not null then
  if length(p_screenshot_base64)>333336 then raise exception 'Screenshot too large'; end if;
  img:=decode(p_screenshot_base64,'base64');
  if octet_length(img)>250000 or octet_length(img)<5 or substring(img from 1 for 3)<>decode('ffd8ff','hex') or substring(img from octet_length(img)-1 for 2)<>decode('ffd9','hex') then raise exception 'Use a valid JPEG screenshot'; end if;
 end if;
 insert into private.member_beta_results(member_id,user_id,task_id,status,feedback,screenshot)
 values(m,u,p_task_id,p_status,btrim(coalesce(p_feedback,'')),case when p_remove_screenshot then null else img end)
 on conflict(member_id,user_id,task_id) do update set status=excluded.status,feedback=excluded.feedback,screenshot=case when p_remove_screenshot then null when img is not null then img else private.member_beta_results.screenshot end,updated_at=now()
 returning * into r;
 return jsonb_build_object('task_id',r.task_id,'status',r.status,'feedback',r.feedback,'has_screenshot',r.screenshot is not null,'updated_at',r.updated_at);
end $$;
create function public.admin_member_beta_overview() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare roster jsonb;
begin
 if not private.member_beta_is_admin() then raise exception 'Admin login required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('member_id',m.id,'user_id',m.user_id,'code',coalesce(m.member_code,m.membership_id,''),'name',coalesce(m.full_name,m.name,'Member'),'branch',coalesce(m.branch,''),'coach',coalesce(m.coach_name,''),'enrolled',e.member_id is not null,'enabled',coalesce(e.enabled,false),'results',private.member_beta_result_list(m.id,m.user_id)) order by m.member_code),'[]'::jsonb)
 into roster from public.members m join public.profiles p on p.id=m.user_id and p.member_id=m.id and p.role='member'
 left join private.member_beta_enrollment e on e.member_id=m.id and e.user_id=m.user_id
 where not coalesce(m.is_demo,false);
 return roster;
end $$;
create function public.admin_member_beta_set_enabled(p_member_id uuid,p_enabled boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
 if not private.member_beta_is_admin() then raise exception 'Admin login required'; end if;
 if p_enabled is null then raise exception 'Choose enabled or paused'; end if;
 select m.user_id into u from public.members m join public.profiles p on p.id=m.user_id and p.member_id=m.id and p.role='member' where m.id=p_member_id and not coalesce(m.is_demo,false);
 if u is null then raise exception 'Choose a linked real member'; end if;
 insert into private.member_beta_enrollment(member_id,user_id,enabled,updated_by)
 values(p_member_id,u,p_enabled,(select auth.uid()))
 on conflict(member_id,user_id) do update set enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now();
 return p_enabled;
end $$;
create function public.member_beta_screenshot(p_task_id text,p_member_id uuid default null,p_user_id uuid default null) returns text language plpgsql stable security definer set search_path='' as $$
declare m uuid; u uuid; img bytea;
begin
 if private.member_beta_is_admin() then m:=p_member_id;u:=p_user_id;
 else
  m:=private.member_beta_identity();u:=(select auth.uid());
  if m is null or not exists(select 1 from private.member_beta_enrollment e where e.member_id=m and e.user_id=u and e.enabled) or (p_member_id is not null and p_member_id<>m) or (p_user_id is not null and p_user_id<>u) then raise exception 'Access denied'; end if;
 end if;
 select screenshot into img from private.member_beta_results where member_id=m and user_id=u and task_id=p_task_id;
 return encode(img,'base64');
end $$;
revoke all on function public.member_beta_overview(),public.member_beta_save(text,text,text,text,boolean),public.admin_member_beta_overview(),public.admin_member_beta_set_enabled(uuid,boolean),public.member_beta_screenshot(text,uuid,uuid) from public,anon;
grant execute on function public.member_beta_overview(),public.member_beta_save(text,text,text,text,boolean),public.admin_member_beta_overview(),public.admin_member_beta_set_enabled(uuid,boolean),public.member_beta_screenshot(text,uuid,uuid) to authenticated;
