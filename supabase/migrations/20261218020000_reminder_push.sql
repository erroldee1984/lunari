-- Own preferences and installation tokens are accessible only through scoped RPCs.
create table private.reminder_follows (
  follower_id uuid not null references public.members(id) on delete cascade,
  followed_id uuid not null references public.members(id) on delete cascade,
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);

create table private.reminder_devices (
  id uuid primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  token text not null unique,
  registered_at timestamptz not null default now()
);
create index reminder_devices_member_idx on private.reminder_devices (member_id);

-- One logical reminder, fanned out to the recipient's registered devices.
create table private.reminder_log (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.members(id) on delete cascade,
  subject_id uuid not null references public.members(id) on delete cascade,
  local_date date not null,
  queued_at timestamptz not null,
  unique (recipient_id, subject_id, local_date)
);

create table private.reminder_deliveries (
  id bigint generated always as identity primary key,
  reminder_id uuid not null references private.reminder_log(id) on delete cascade,
  device_id uuid not null references private.reminder_devices(id) on delete cascade,
  token text not null,
  ticket_id text,
  checked_at timestamptz
);

alter table private.reminder_follows enable row level security;
alter table private.reminder_devices enable row level security;
alter table private.reminder_log enable row level security;
alter table private.reminder_deliveries enable row level security;
revoke all on private.reminder_follows, private.reminder_devices, private.reminder_log,
  private.reminder_deliveries from public, anon, authenticated;
revoke update (reminder_time, timezone) on public.members from authenticated;

create function public.get_my_reminder_follows()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(followed_id), '{}'::uuid[])
  from private.reminder_follows where follower_id = private.current_member_id();
$$;

create function public.set_my_reminder_follow(p_followed_id uuid, p_follow boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
begin
  if v_member is null or p_followed_id is null or p_followed_id = v_member
    or p_follow is null or not private.member_in_current_household(p_followed_id) then
    raise exception 'invalid_reminder_follow' using errcode = '42501';
  end if;

  if p_follow then
    insert into private.reminder_follows (follower_id, followed_id)
    values (v_member, p_followed_id) on conflict do nothing;
  else
    delete from private.reminder_follows where follower_id = v_member and followed_id = p_followed_id;
  end if;
end;
$$;

create function public.set_my_reminder_time(p_time time)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
begin
  if v_member is null then
    raise exception 'not_in_household' using errcode = '42501';
  end if;
  if p_time is null or p_time = time '24:00' or extract(second from p_time) <> 0 then
    raise exception 'invalid_reminder_time' using errcode = '22023';
  end if;
  update public.members set reminder_time = p_time where id = v_member;
end;
$$;

create function public.register_reminder_device(
  p_member_id uuid, p_device_id uuid, p_token text, p_timezone text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
begin
  if v_member is null or v_member is distinct from p_member_id then
    raise exception 'reminder_account_changed' using errcode = '42501';
  end if;
  if p_device_id is null or p_token is null
    or p_token !~ '^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]{1,128}\]$'
    or not exists (select from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'invalid_reminder_device' using errcode = '22023';
  end if;

  -- The same token can survive a reinstall. Keep one owner per token and one
  -- token per installation. Sync from the app is serialized per installation.
  delete from private.reminder_devices where token = p_token and id <> p_device_id;
  insert into private.reminder_devices (id, member_id, token)
  values (p_device_id, v_member, p_token)
  on conflict (id) do update set member_id = excluded.member_id, token = excluded.token, registered_at = now();

  update public.members set timezone = p_timezone
  where id = v_member and timezone is distinct from p_timezone;
end;
$$;

create function public.unregister_reminder_device(p_device_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.reminder_devices where id = p_device_id and member_id = private.current_member_id();
$$;

revoke all on function public.get_my_reminder_follows(), public.set_my_reminder_follow(uuid, boolean),
  public.set_my_reminder_time(time), public.register_reminder_device(uuid, uuid, text, text),
  public.unregister_reminder_device(uuid) from public, anon, authenticated;
grant execute on function public.get_my_reminder_follows(), public.set_my_reminder_follow(uuid, boolean),
  public.set_my_reminder_time(time), public.register_reminder_device(uuid, uuid, text, text),
  public.unregister_reminder_device(uuid) to authenticated;

create function private.reminder_body(p_name text, p_estimate date, p_today date)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_estimate > p_today then
      format('%s is estimated to start in about %s %s (%s).',
        p_name, p_estimate - p_today, case when p_estimate - p_today = 1 then 'day' else 'days' end,
        to_char(p_estimate, 'Mon FMDD'))
    when p_estimate = p_today then format('%s may start today (estimate).', p_name)
    else format('%s is about %s %s past the estimate. Has it started?',
      p_name, p_today - p_estimate, case when p_today - p_estimate = 1 then 'day' else 'days' end)
  end;
$$;

create function private.due_reminders(p_now timestamptz)
returns table (recipient_id uuid, subject_id uuid, local_date date, body text)
language sql
stable
set search_path = ''
as $$
  with recipients as (
    select m.id, m.household_id, m.reminder_time,
      p_now at time zone coalesce(tz.name, 'Asia/Manila') as local_now
    from public.members m
    left join pg_catalog.pg_timezone_names tz on tz.name = m.timezone
    where exists (select from private.reminder_devices d where d.member_id = m.id)
  ), subscriptions as (
    select r.*, r.id as subject_id from recipients r
    union all
    select r.*, f.followed_id
    from recipients r join private.reminder_follows f on f.follower_id = r.id
  )
  select s.id, subject.id, s.local_now::date,
    private.reminder_body(case when s.id = subject.id then 'Your period'
      else subject.display_name || '''s period' end, p.estimate, s.local_now::date)
  from subscriptions s
  join public.members subject on subject.id = s.subject_id and subject.household_id = s.household_id
  join lateral (
    select l.id from public.periods l where l.member_id = subject.id
    order by l.start_date desc, l.created_at desc, l.id limit 1
  ) latest on true
  join lateral (
    -- Fixed cycle v1 moves overdue predictions forward, retaining days_late.
    select (predicted_start - days_late) as estimate
    from public.predictions where member_id = subject.id and cycle_index = 1
      and is_active and based_on_period_id = latest.id
    order by computed_at desc, id limit 1
  ) p on true
  where s.local_now::time >= s.reminder_time and p.estimate <= s.local_now::date + 3;
$$;

-- Claim before sending, in a transaction with no external side effects.
create function private.claim_reminders(p_now timestamptz)
returns bigint[]
language sql
set search_path = ''
as $$
  with claimed as (
    insert into private.reminder_log (recipient_id, subject_id, local_date, queued_at)
    select recipient_id, subject_id, local_date, p_now from private.due_reminders(p_now)
    on conflict (recipient_id, subject_id, local_date) do nothing
    returning id, recipient_id
  ), deliveries as (
    insert into private.reminder_deliveries (reminder_id, device_id, token)
    select c.id, d.id, d.token from claimed c
    join private.reminder_devices d on d.member_id = c.recipient_id
    returning id
  )
  select coalesce(array_agg(id order by id), '{}'::bigint[]) from deliveries;
$$;

create function private.expo_push_request(p_receipts boolean, p_body jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_response private.http_response;
begin
  perform set_config('http.curlopt_timeout_ms', '5000', true);
  select * into v_response from private.http_post(
    case when p_receipts then 'https://exp.host/--/api/v2/push/getReceipts'
      else 'https://exp.host/--/api/v2/push/send' end,
    p_body::text,
    'application/json'
  );
  if v_response.status between 200 and 299 and v_response.content is json then
    return v_response.content::jsonb->'data';
  end if;
  raise warning 'Lunari reminder: Expo returned HTTP %', v_response.status;
  return null;
exception when others then
  raise warning 'Lunari reminder: Expo request failed (%)', sqlstate;
  return null;
end;
$$;

create function private.apply_reminder_response(p_delivery_id bigint, p_receipt boolean, p_result jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_delivery private.reminder_deliveries;
begin
  select * into v_delivery from private.reminder_deliveries where id = p_delivery_id;
  if not found then return; end if;

  if p_result->'details'->>'error' = 'DeviceNotRegistered' then
    delete from private.reminder_devices d using private.reminder_log l
    where l.id = v_delivery.reminder_id and d.id = v_delivery.device_id
      and d.member_id = l.recipient_id and d.token = v_delivery.token
      and d.registered_at <= l.queued_at;
    delete from private.reminder_deliveries where id = p_delivery_id;
  elsif not p_receipt and p_result->>'status' = 'ok' and p_result->>'id' is not null then
    update private.reminder_deliveries set ticket_id = p_result->>'id' where id = p_delivery_id;
  elsif not p_receipt or p_result is not null then
    if coalesce(p_result->>'status', 'error') <> 'ok' then
      raise log 'Lunari reminder: Expo did not accept delivery %', p_delivery_id;
    end if;
    delete from private.reminder_deliveries where id = p_delivery_id;
  end if;
end;
$$;

create function private.send_reminder_batch(p_deliveries bigint[], p_now timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_batch record;
  v_result jsonb;
  v_index integer;
begin
  -- Recheck the estimate, following and device ownership after the claim
  -- committed, so changes made while the job was queuing can cancel a send.
  -- A malformed project token can reject a whole Expo batch. Keep each
  -- household's requests separate so the failure cannot affect another one.
  for v_batch in
    select array_agg(d.id order by d.id) as ids, jsonb_agg(jsonb_build_object(
      'to', device.token, 'title', 'Lunari reminder', 'body', due.body,
      'channelId', 'lunari-reminders', 'priority', 'high', 'ttl', 3600,
      'data', jsonb_build_object('type', 'period-reminder', 'memberId', l.subject_id, 'reminderId', l.id)
    ) order by d.id) as payload
    from private.reminder_deliveries d
    join private.reminder_log l on l.id = d.reminder_id
    join private.reminder_devices device on device.id = d.device_id
      and device.token = d.token and device.member_id = l.recipient_id
    join public.members recipient on recipient.id = l.recipient_id
    join private.due_reminders(p_now) due on due.recipient_id = l.recipient_id
      and due.subject_id = l.subject_id and due.local_date = l.local_date
    where d.id = any (p_deliveries) and d.ticket_id is null
    group by recipient.household_id
  loop
    v_result := private.expo_push_request(false, v_batch.payload);
    for v_index in 1..cardinality(v_batch.ids) loop
      perform private.apply_reminder_response(v_batch.ids[v_index], false, v_result->(v_index - 1));
    end loop;
  end loop;

  delete from private.reminder_deliveries where id = any (p_deliveries) and ticket_id is null;
end;
$$;

create function private.check_reminder_receipts(p_now timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_row record;
  v_result jsonb;
  v_payload jsonb;
  v_ids bigint[];
begin
  delete from private.reminder_deliveries d using private.reminder_log l
  where d.reminder_id = l.id and l.queued_at < p_now - interval '24 hours';

  select array_agg(id), jsonb_build_object('ids', jsonb_agg(ticket_id))
  into v_ids, v_payload
  from (
    select d.id, d.ticket_id from private.reminder_deliveries d
    join private.reminder_log l on l.id = d.reminder_id
    where d.ticket_id is not null and l.queued_at <= p_now - interval '15 minutes'
    order by d.checked_at nulls first, d.id limit 1000
  ) pending;

  if v_ids is null then return; end if;
  v_result := private.expo_push_request(true, v_payload);
  update private.reminder_deliveries set checked_at = p_now where id = any (v_ids);

  for v_row in select id, ticket_id from private.reminder_deliveries where id = any (v_ids) loop
    perform private.apply_reminder_response(v_row.id, true, v_result->v_row.ticket_id);
  end loop;
end;
$$;

-- pg_cron calls this procedure as a single top-level CALL. The committed claim
-- prevents a retry after an ambiguous HTTP outcome from sending again today.
create procedure private.run_reminders()
language plpgsql
as $$
declare
  v_deliveries bigint[];
  v_start integer;
begin
  v_deliveries := private.claim_reminders(pg_catalog.clock_timestamp());
  commit;

  for v_start in 1..pg_catalog.cardinality(v_deliveries) by 100 loop
    perform private.send_reminder_batch(v_deliveries[v_start:v_start + 99], pg_catalog.clock_timestamp());
    commit;
  end loop;

  perform private.check_reminder_receipts(pg_catalog.clock_timestamp());
end;
$$;

revoke all on procedure private.run_reminders() from public, anon, authenticated;
-- Quarter-hour offsets in current IANA time zones give recipients a final
-- 23:59 run, so even a reminder set near midnight has a same-day slot.
select cron.schedule('lunari-reminder-push', '14,29,44,59 * * * *', 'call private.run_reminders();');
