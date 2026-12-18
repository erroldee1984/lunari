begin;

do $$
declare
  v_alice_user uuid := 'a1000000-0000-0000-0000-000000000010';
  v_beth_user uuid := 'b1000000-0000-0000-0000-000000000010';
  v_outside_user uuid := 'c1000000-0000-0000-0000-000000000010';
  v_alice_device uuid := 'a2000000-0000-0000-0000-000000000010';
  v_alice_second_device uuid := 'a2000000-0000-0000-0000-000000000011';
  v_beth_device uuid := 'b2000000-0000-0000-0000-000000000010';
  v_alice uuid;
  v_beth uuid;
  v_outside uuid;
  v_household jsonb;
  v_period uuid;
  v_claimed bigint[];
  v_delivery bigint;
  v_body text;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_alice_user, 'authenticated', 'authenticated', 'reminder-a@example.test', '{}', '{}', now(), now()),
    (v_beth_user, 'authenticated', 'authenticated', 'reminder-b@example.test', '{}', '{}', now(), now()),
    (v_outside_user, 'authenticated', 'authenticated', 'reminder-c@example.test', '{}', '{}', now(), now());

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_outside_user::text, true);
  v_outside := (public.create_household('Another household', 'Outside', 'Asia/Manila')->'member'->>'id')::uuid;
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  v_household := public.create_household('Reminder test', 'Alice', 'Asia/Manila');
  v_alice := (v_household->'member'->>'id')::uuid;
  perform set_config('request.jwt.claim.sub', v_beth_user::text, true);
  v_beth := (public.join_household(v_household->'household'->>'invite_code', 'Beth', 'America/Los_Angeles')->'member'->>'id')::uuid;

  perform public.register_reminder_device(v_beth, v_beth_device, 'ExponentPushToken[beth]', 'America/Los_Angeles');
  perform public.set_my_reminder_follow(v_alice, true);
  perform public.set_my_reminder_time('08:15');
  if public.get_my_reminder_follows() is distinct from array[v_alice] then
    raise exception 'Expected Beth to follow Alice';
  end if;
  perform public.set_my_reminder_follow(v_alice, false);
  if cardinality(public.get_my_reminder_follows()) <> 0 then
    raise exception 'Unfollow did not remove Alice';
  end if;
  perform public.set_my_reminder_follow(v_alice, true);
  begin
    perform public.set_my_reminder_follow(v_outside, true);
    raise exception 'Cross-household follow accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.register_reminder_device(v_alice, v_beth_device, 'ExponentPushToken[beth]', 'Asia/Manila');
    raise exception 'Cross-account device registration accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.members set reminder_time = '09:00' where id = v_alice;
    raise exception 'Housemate altered Alice''s reminder time';
  exception when insufficient_privilege then null;
  end;

  -- A household member logs Alice's period on her behalf.
  v_period := (public.save_period(null, v_alice, '2026-10-23', '2026-10-27')->>'id')::uuid;
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  perform public.register_reminder_device(v_alice, v_alice_device, 'ExpoPushToken[alice]', 'Asia/Manila');
  perform public.register_reminder_device(v_alice, v_alice_second_device, 'ExpoPushToken[alice2]', 'Asia/Manila');

  reset role;
  update private.reminder_devices set registered_at = '2026-11-01 00:00Z';
  update public.predictions set predicted_start = '2026-11-18', predicted_end = '2026-11-22', days_late = 0
  where member_id = v_alice and cycle_index = 1;

  if exists (select from private.due_reminders('2026-11-14 17:00Z')) then
    raise exception 'Reminder became due more than three days before estimate';
  end if;
  if exists (select from private.due_reminders('2026-11-14 23:59Z')) then
    raise exception 'Reminder became due before Alice''s local reminder time';
  end if;

  select body into v_body from private.due_reminders('2026-11-15 00:00Z') where recipient_id = v_alice;
  if v_body is distinct from 'Your period is estimated to start in about 3 days (Nov 18).' then
    raise exception 'Incorrect wording or Manila start: %', v_body;
  end if;
  if exists (select from private.due_reminders('2026-11-15 16:00Z') where recipient_id = v_beth) then
    raise exception 'Follower used the subject''s date or ignored her saved 08:15 time';
  end if;
  select body into v_body from private.due_reminders('2026-11-15 16:15Z') where recipient_id = v_beth;
  if v_body is distinct from 'Alice''s period is estimated to start in about 3 days (Nov 18).' then
    raise exception 'Wrong follower wording or timezone: %', v_body;
  end if;
  select body into v_body from private.due_reminders('2026-11-18 00:00Z') where recipient_id = v_alice;
  if v_body is distinct from 'Your period may start today (estimate).' then
    raise exception 'Incorrect on-date wording: %', v_body;
  end if;

  -- Predictor moves its stored start forward for overdue periods.
  update public.predictions set predicted_start = '2026-11-19', predicted_end = '2026-11-23', days_late = 1
  where member_id = v_alice and cycle_index = 1;
  select body into v_body from private.due_reminders('2026-11-19 00:00Z') where recipient_id = v_alice;
  if v_body is distinct from 'Your period is about 1 day past the estimate. Has it started?' then
    raise exception 'Incorrect overdue wording: %', v_body;
  end if;
  select body into v_body from private.due_reminders('2027-01-01 00:00Z') where recipient_id = v_alice;
  if v_body is distinct from 'Your period is about 44 days past the estimate. Has it started?' then
    raise exception 'Overdue reminder stopped or drifted: %', v_body;
  end if;

  v_claimed := private.claim_reminders('2026-11-15 16:15Z');
  -- At 16:15Z it is already the 16th in Manila and still the 15th in LA.
  if cardinality(v_claimed) <> 1 then raise exception 'Expected only one due device in LA'; end if;
  v_claimed := private.claim_reminders('2026-11-16 00:00Z');
  if cardinality(v_claimed) <> 2 then raise exception 'Expected Alice''s two devices'; end if;
  if cardinality(private.claim_reminders('2026-11-16 00:15Z')) <> 0 then
    raise exception 'Repeated job claimed a duplicate on the same local date';
  end if;
  if (select count(*) from private.reminder_log where subject_id = v_alice) <> 2 then
    raise exception 'Expected one log per recipient/subject/day';
  end if;

  update public.members set reminder_time = '23:59' where id = v_alice;
  if exists (select from private.due_reminders('2026-11-17 15:58Z') where recipient_id = v_alice)
    or not exists (select from private.due_reminders('2026-11-17 15:59Z') where recipient_id = v_alice) then
    raise exception 'Expected a 23:59 reminder to become due on the same local date';
  end if;
  if not exists (select from cron.job where jobname = 'lunari-reminder-push' and schedule = '14,29,44,59 * * * *') then
    raise exception 'The scheduler has no run at the last minute of each local day';
  end if;

  select id into v_delivery from private.reminder_deliveries where device_id = v_alice_second_device;
  perform private.apply_reminder_response(v_delivery, false, '{"status":"ok","id":"test-ticket"}');
  perform private.apply_reminder_response(v_delivery, true, null);
  if not exists (select from private.reminder_deliveries where id = v_delivery and ticket_id = 'test-ticket') then
    raise exception 'A missing receipt lost the pending ticket';
  end if;
  perform private.apply_reminder_response(v_delivery, true, '{"status":"error","details":{"error":"DeviceNotRegistered"}}');
  if exists (select from private.reminder_devices where id = v_alice_second_device) then
    raise exception 'An invalid Expo token survived receipt processing';
  end if;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_beth_user::text, true);
  perform public.save_period(null, v_alice, '2026-11-18', null);
  reset role;
  -- A stale prediction from the old period must also be ignored.
  update public.predictions set based_on_period_id = v_period, predicted_start = '2026-11-18', predicted_end = '2026-11-22'
  where member_id = v_alice and cycle_index = 1;
  if exists (select from private.due_reminders('2026-11-18 16:15Z') where subject_id = v_alice) then
    raise exception 'Logging a start did not stop reminders for everyone';
  end if;

  set local role authenticated;
  perform public.unregister_reminder_device(v_alice_device);
  if not exists (select from public.members where id = v_alice) then
    raise exception 'Fixture household is missing';
  end if;
  reset role;
  if not exists (select from private.reminder_devices where id = v_alice_device) then
    raise exception 'Housemate removed another member''s installation';
  end if;
  set local role anon;
  if has_function_privilege(current_user, 'public.register_reminder_device(uuid,uuid,text,text)', 'execute')
    or has_function_privilege(current_user, 'public.set_my_reminder_time(time)', 'execute') then
    raise exception 'Anonymous callers can register reminder devices or preferences';
  end if;
end;
$$;

rollback;
