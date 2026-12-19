-- Reminders as silent data pushes (follow-up to issue #11).
-- A push with a title is shown by Android itself while Lunari is in the
-- background or closed, without the Started today / Not yet buttons. A silent
-- push (data and contentAvailable only, as Expo documents for headless
-- notifications) instead wakes the app's background task, which shows the
-- reminder with its buttons. The text travels in data.reminderTitle and
-- data.reminderBody. Installations without that task show nothing, so every
-- phone needs the matching build.

-- Unchanged from 20261219000000_notification_actions.sql except for the payload.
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
      'to', device.token, 'contentAvailable', true, 'priority', 'high', 'ttl', 3600,
      'data', jsonb_build_object('type', 'period-reminder', 'memberId', l.subject_id, 'reminderId', l.id,
        'reminderTitle', 'Lunari reminder', 'reminderBody', due.body)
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
