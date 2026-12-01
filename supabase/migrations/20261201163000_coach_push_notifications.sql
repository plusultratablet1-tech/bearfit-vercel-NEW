-- Coach-only opt-in subscriptions; no changes to attendance, bookings or balances.
create table private.coach_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  refreshed_at timestamptz not null default now()
);
alter table private.coach_push_subscriptions enable row level security;
revoke all on private.coach_push_subscriptions from public, anon, authenticated;
create index coach_push_subscriptions_user_idx on private.coach_push_subscriptions(user_id);

create table private.coach_push_claims (
  subscription_id uuid not null references private.coach_push_subscriptions(id) on delete cascade,
  event_key text not null,
  claimed_at timestamptz not null default now(),
  primary key(subscription_id,event_key)
);
alter table private.coach_push_claims enable row level security;
revoke all on private.coach_push_claims from public, anon, authenticated;

create or replace function public.coach_push_register(p_endpoint text,p_p256dh text,p_auth text)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid();
begin
  if u is null or not exists(select 1 from public.coaches c join public.profiles p on p.id=c.user_id where c.user_id=u and c.is_active and not c.is_demo and p.role='coach') then raise exception 'Active coach required'; end if;
  if p_endpoint is null or length(p_endpoint)>2048 or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)?push\.apple\.com)/[A-Za-z0-9_./~%?=&+:-]+$'
    or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{87}$'
    or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'Unsupported push subscription'; end if;
  -- An endpoint cannot silently be transferred between signed-in users.
  insert into private.coach_push_subscriptions(user_id,endpoint,p256dh,auth_key)
  values(u,p_endpoint,p_p256dh,p_auth)
  on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_key=excluded.auth_key,refreshed_at=now()
    where private.coach_push_subscriptions.user_id=u;
  if not found then raise exception 'This device is linked to another account. Disable notifications and enable them again.';end if;
end $$;
revoke all on function public.coach_push_register(text,text,text) from public,anon,authenticated;
grant execute on function public.coach_push_register(text,text,text) to authenticated;

create or replace function public.coach_push_unregister(p_endpoint text)
returns void language sql security definer set search_path='' as $$
  delete from private.coach_push_subscriptions where user_id=auth.uid() and endpoint=p_endpoint;
$$;
revoke all on function public.coach_push_unregister(text) from public,anon,authenticated;
grant execute on function public.coach_push_unregister(text) to authenticated;

create or replace function public.coach_push_forget_expired(p_id uuid)
returns void language sql security definer set search_path='' as $$
  delete from private.coach_push_subscriptions where id=p_id;
$$;
revoke all on function public.coach_push_forget_expired(uuid) from public,anon,authenticated;
grant execute on function public.coach_push_forget_expired(uuid) to service_role;

-- The worker claims each event per device at most once. No raw member data
-- enters a notification payload. Windows are bounded to avoid stale reminders.
create or replace function public.coach_push_claim_due()
returns table(subscription_id uuid,endpoint text,p256dh text,auth_key text,kind text,event_key text)
language sql security definer set search_path='' as $$
with
active_coaches as (
  select c.id,c.user_id from public.coaches c join public.profiles p on p.id=c.user_id
  where c.is_active and not c.is_demo and p.role='coach'
),
today as (select (now() at time zone 'Asia/Manila')::date d),
work as (
 select c.id coach_id,c.user_id,min(w.starts_at) first_at,max(w.ends_at) last_at
 from active_coaches c join public.coach_work_shifts w on w.coach_id=c.id
 cross join today t
 where (w.starts_at at time zone 'Asia/Manila')::date=t.d and w.response is distinct from 'unavailable'
 group by c.id,c.user_id
),
valid_bookings as (
 select b.id,b.start_at,b.end_at,b.final_schedule_revision,c.id coach_id,c.user_id
 from public.bookings b join active_coaches c on c.user_id=b.assigned_coach_user_id
 join public.members m on m.id=b.member_id
 where b.status='confirmed' and not coalesce(m.is_demo,false)
 and private.coach_branch_allowed(c.id,b.branch)
 and b.start_at between now()-interval '1 day' and now()+interval '1 day'
),
open_work as (
 select b.coach_id,b.user_id,min(b.start_at) first_at,max(b.end_at) last_at
 from valid_bookings b join public.coach_open_gps_week g on g.coach_id=b.coach_id
 cross join today t
 where g.enabled and t.d between g.starts_on and g.ends_on
 and (b.start_at at time zone 'Asia/Manila')::date=t.d
 and not exists(select 1 from work w where w.coach_id=b.coach_id)
 group by b.coach_id,b.user_id
),
windows as (select * from work union all select * from open_work),
events as (
 select w.user_id,'start'::text kind,'start:'||t.d::text event_key
 from windows w cross join today t
 where now() between w.first_at-interval '15 minutes' and w.first_at+interval '15 minutes'
 and not exists(select 1 from public.coach_shifts s where s.coach_id=w.coach_id and (s.clock_in_at at time zone 'Asia/Manila')::date=t.d)
 union all
 select w.user_id,'end','end:'||t.d::text
 from windows w cross join today t
 where now() between w.last_at and w.last_at+interval '30 minutes'
 and exists(select 1 from public.coach_shifts s where s.coach_id=w.coach_id and s.clock_out_at is null and (s.clock_in_at at time zone 'Asia/Manila')::date=t.d)
 union all
 select b.user_id,'upcoming','upcoming:'||b.id::text||':'||coalesce(b.final_schedule_revision,0)::text
 from valid_bookings b where now() between b.start_at-interval '15 minutes' and b.start_at
 union all
 select b.user_id,'arrival','arrival:'||b.id::text||':'||coalesce(b.final_schedule_revision,0)::text
 from valid_bookings b join public.member_training_arrivals a on a.booking_id=b.id and a.final_schedule_revision=b.final_schedule_revision
 where a.checked_in_at between now()-interval '5 minutes' and now()
),
candidates as (
 select distinct s.id,s.endpoint,s.p256dh,s.auth_key,e.kind,e.event_key
 from events e join private.coach_push_subscriptions s on s.user_id=e.user_id
 where s.refreshed_at>now()-interval '30 days'
 and not exists(select 1 from private.coach_push_claims cl where cl.subscription_id=s.id and cl.event_key=e.event_key)
 order by s.id,e.event_key limit 100
),
claimed as (
 insert into private.coach_push_claims(subscription_id,event_key)
 select id,event_key from candidates
 on conflict do nothing returning subscription_id,event_key
)
select c.id,c.endpoint,c.p256dh,c.auth_key,c.kind,c.event_key from candidates c join claimed cl on cl.subscription_id=c.id and cl.event_key=c.event_key;
$$;
revoke all on function public.coach_push_claim_due() from public,anon,authenticated;
grant execute on function public.coach_push_claim_due() to service_role;

-- Scheduler and credentials intentionally provisioned separately after preview QA.
