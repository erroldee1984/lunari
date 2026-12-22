-- Database-level tests for Issue #49: a Planner's reminders say they can't log.
-- Runs inside a rolled-back transaction so it leaves the database clean.

begin;

-- Records what would be sent to Expo instead of sending it.
create temp table sent_pushes (push jsonb);
create or replace function private.expo_push_request(p_receipts boolean, p_body jsonb)
returns jsonb
language plpgsql
as $$
begin
  insert into pg_temp.sent_pushes select value from jsonb_array_elements(p_body);
  return (select jsonb_agg(jsonb_build_object('status', 'ok', 'id', 'ticket-' || (value->'data'->>'reminderId')))
    from jsonb_array_elements(p_body));
end;
$$;

do $$
declare
  v_alice_user uuid := 'a4900000-0000-0000-0000-000000000001';
  v_beth_user uuid := 'a4900000-0000-0000-0000-000000000002';
  v_pia_user uuid := 'a4900000-0000-0000-0000-000000000003';
  v_now timestamptz := date_trunc('day', now()) + interval '12 hours';
  v_household jsonb;
  v_code text;
  v_alice uuid;
  v_beth uuid;
  v_pia uuid;
  v_got jsonb;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select id, 'authenticated', 'authenticated', 'planrem-' || right(id::text, 1) || '@example.test', '{}', '{}', now(), now()
  from unnest(array[v_alice_user, v_beth_user, v_pia_user]) as id;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  v_household := public.create_household('Planner reminders', 'Alice', 'UTC');
  v_code := v_household->'household'->>'invite_code';
  v_alice := (v_household->'member'->>'id')::uuid;
  -- Her next period is overdue, so reminders about her are due.
  perform public.save_period(null, v_alice, current_date - 30, current_date - 26);
  perform public.register_reminder_device(v_alice, gen_random_uuid(), 'ExpoPushToken[planrem-alice]', 'UTC');
  perform public.set_my_reminder_time('00:00');

  perform set_config('request.jwt.claim.sub', v_beth_user::text, true);
  v_beth := (public.join_household_with_role(v_code, 'Beth', 'member', 'UTC')->'member'->>'id')::uuid;
  perform public.register_reminder_device(v_beth, gen_random_uuid(), 'ExpoPushToken[planrem-beth]', 'UTC');
  perform public.set_my_reminder_time('00:00');
  perform public.set_my_reminder_follow(v_alice, true);

  -- A Planner follows a Member and sets their own time, the same as a Member.
  perform set_config('request.jwt.claim.sub', v_pia_user::text, true);
  v_pia := (public.join_household_with_role(v_code, 'Pia', 'planner', 'UTC')->'member'->>'id')::uuid;
  perform public.register_reminder_device(v_pia, gen_random_uuid(), 'ExpoPushToken[planrem-pia]', 'UTC');
  perform public.set_my_reminder_time('00:00');
  perform public.set_my_reminder_follow(v_alice, true);
  if public.get_my_reminder_follows() is distinct from array[v_alice] then
    raise exception 'A Planner could not follow a Member';
  end if;
  reset role;
  update private.reminder_devices set registered_at = v_now - interval '2 days'
  where member_id in (v_alice, v_beth, v_pia);

  perform private.send_reminder_batch(private.claim_reminders(v_now), v_now);

  -- Everyone hears about Alice; only the Planner's copy says they can't log.
  select jsonb_object_agg(push->>'to', push->'data'->'canLog') into v_got
  from sent_pushes where push->>'to' like 'ExpoPushToken[planrem-%';
  if v_got is distinct from jsonb_build_object(
    'ExpoPushToken[planrem-alice]', true, 'ExpoPushToken[planrem-beth]', true, 'ExpoPushToken[planrem-pia]', false) then
    raise exception 'Wrong canLog per recipient: %', v_got;
  end if;

  select push into v_got from sent_pushes where push->>'to' = 'ExpoPushToken[planrem-pia]';
  if v_got->'data'->>'type' is distinct from 'period-reminder'
    or v_got->'data'->>'memberId' is distinct from v_alice::text
    or v_got->'data'->>'reminderTitle' is distinct from 'Lunari reminder'
    or coalesce(v_got->'data'->>'reminderBody', '') not like 'Alice''s period%' then
    raise exception 'A Planner''s reminder lost its text: %', v_got;
  end if;
  -- A title or category would make Android show the push itself, not the background task.
  if v_got ?| array['title', 'body', 'channelId', 'categoryId']
    or v_got->'contentAvailable' is distinct from 'true'::jsonb then
    raise exception 'A Planner''s reminder is not a silent push: %', v_got;
  end if;

  -- The role counts when the reminder is sent, not when it was followed.
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  perform public.set_member_role(v_pia, 'member');
  perform public.set_member_role(v_beth, 'planner');
  delete from sent_pushes;
  v_now := v_now + interval '1 day';
  perform private.send_reminder_batch(private.claim_reminders(v_now), v_now);
  select jsonb_object_agg(push->>'to', push->'data'->'canLog') into v_got
  from sent_pushes where push->>'to' like 'ExpoPushToken[planrem-%';
  if v_got is distinct from jsonb_build_object(
    'ExpoPushToken[planrem-alice]', true, 'ExpoPushToken[planrem-beth]', false, 'ExpoPushToken[planrem-pia]', true) then
    raise exception 'canLog did not follow the role change: %', v_got;
  end if;
end;
$$;

rollback;
