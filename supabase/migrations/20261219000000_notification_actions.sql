-- Issue #11: one-tap answers from the reminder notification.
--   * Reminder pushes carry the category whose Android action buttons the app
--     registers: Started today and Not yet.
--   * Started today calls log_period_start_from_reminder, which logs the start
--     (the audit trigger records who tapped it). Prediction triggers then move
--     the estimate on, which stops that member's reminders for every recipient.

-- Security definer so it can call private.current_member_id(); the household
-- check below replaces RLS for the reads, and save_period checks it again.
create function public.log_period_start_from_reminder(p_member_id uuid, p_start_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.current_member_id();
  v_name text;
  v_period_id uuid;
  v_start date;
  v_already boolean := true;
begin
  if v_actor is null then
    raise exception 'not_in_household' using errcode = '42501';
  end if;
  -- The date is the tapper's local today; allow for any time zone's offset.
  if p_start_date is null or p_start_date not between current_date - 1 and current_date + 1 then
    raise exception 'invalid_start_date' using errcode = '22023';
  end if;
  if not private.member_in_current_household(p_member_id) then
    raise exception 'member_not_in_household' using errcode = '42501';
  end if;
  select display_name into v_name from public.members where id = p_member_id;

  -- Several recipients can answer the same reminder at once.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('lunari-reminder-start:' || p_member_id::text));

  -- A start logged in the last 10 days (or a day ahead, from a recipient in a
  -- later time zone) means this reminder is stale or was already answered.
  select id, start_date into v_period_id, v_start
  from public.periods
  where member_id = p_member_id and start_date between p_start_date - 10 and p_start_date + 1
  order by start_date desc, created_at desc
  limit 1;

  if v_period_id is null then
    select (saved->>'id')::uuid, (saved->>'start_date')::date into v_period_id, v_start
    from public.save_period(null, p_member_id, p_start_date, null) as saved;
    v_already := false;
  end if;

  return jsonb_build_object(
    'period_id', v_period_id,
    'start_date', v_start,
    'already_logged', v_already,
    'member_name', v_name,
    'is_self', p_member_id = v_actor
  );
end;
$$;

revoke all on function public.log_period_start_from_reminder(uuid, date) from public, anon, authenticated;
grant execute on function public.log_period_start_from_reminder(uuid, date) to authenticated;

-- Unchanged from 20261218020000_reminder_push.sql except for categoryId.
create or replace function private.send_reminder_batch(p_deliveries bigint[], p_now timestamptz)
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
      'channelId', 'lunari-reminders', 'categoryId', 'periodreminder', 'priority', 'high', 'ttl', 3600,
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
