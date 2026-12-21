-- Database-level tests for Issue #45: leaving a household.
-- Runs inside a rolled-back transaction so it leaves the database clean.

begin;

do $$
declare
  v_user_a uuid := '81111111-1111-1111-1111-111111111111';
  v_user_b uuid := '82222222-2222-2222-2222-222222222222';
  v_user_c uuid := '83333333-3333-3333-3333-333333333333';
  v_signup_a jsonb;
  v_join_b jsonb;
  v_signup_c jsonb;
  v_household_1 uuid;
  v_household_2 uuid;
  v_code_1 text;
  v_member_a uuid;
  v_member_b uuid;
  v_member_c uuid;
  v_period_a uuid;
  v_period_b uuid;
  v_day_off_a uuid;
  v_device_a uuid := '84444444-4444-4444-4444-444444444444';
  v_device_b uuid := '85555555-5555-5555-5555-555555555555';
  v_reminder_ab uuid;
  v_reminder_ba uuid;
  v_result jsonb;
  v_logged_by uuid;
  v_updated_by uuid;
  v_added_by uuid;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_user_a, 'authenticated', 'authenticated', 'leave-a@example.test', '{}', '{}', now(), now()),
    (v_user_b, 'authenticated', 'authenticated', 'leave-b@example.test', '{}', '{}', now(), now()),
    (v_user_c, 'authenticated', 'authenticated', 'leave-c@example.test', '{}', '{}', now(), now());

  -- Anonymous callers cannot execute leave_household.
  set local role anon;
  if has_function_privilege(current_user, 'public.leave_household()', 'execute') then
    raise exception 'Anonymous callers must not have execute privilege on leave_household';
  end if;
  reset role;

  -- Authenticated user without a household gets not_in_household.
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  begin
    perform public.leave_household();
    raise exception 'Expected not_in_household when caller has no household';
  exception when insufficient_privilege then
    if sqlerrm <> 'not_in_household' then raise; end if;
  end;

  -- Create Household 1 with member A and member B, and Household 2 with member C.
  v_signup_a := public.create_household('Family One', 'Alice', 'Asia/Manila');
  v_household_1 := (v_signup_a->'household'->>'id')::uuid;
  v_code_1 := v_signup_a->'household'->>'invite_code';
  v_member_a := (v_signup_a->'member'->>'id')::uuid;

  perform set_config('request.jwt.claim.sub', v_user_b::text, true);
  v_join_b := public.join_household(v_code_1, 'Bea', 'Asia/Manila');
  v_member_b := (v_join_b->'member'->>'id')::uuid;

  perform set_config('request.jwt.claim.sub', v_user_c::text, true);
  v_signup_c := public.create_household('Family Two', 'Carla', 'Asia/Manila');
  v_household_2 := (v_signup_c->'household'->>'id')::uuid;
  v_member_c := (v_signup_c->'member'->>'id')::uuid;

  -- Seed member A's own period (flow, symptoms, dated symptoms, predictions),
  -- a period for member B logged/updated by member A, and a custom day off added by A.
  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  v_period_a := (public.save_period(
    null, v_member_a, '2026-12-01', '2026-12-03', 'Alice note',
    '[{"date":"2026-12-01","flow":"medium"}]', array['Cramps']
  )->>'id')::uuid;
  perform public.update_period_day(v_period_a, '2026-12-01', array['Headache'], false);

  v_period_b := (public.save_period(
    null, v_member_b, '2026-12-05', '2026-12-07', 'Logged by Alice',
    '[{"date":"2026-12-05","flow":"light"}]', array['Tired']
  )->>'id')::uuid;

  insert into public.custom_days_off (date, label)
  values ('2026-12-26', 'Family outing')
  returning id into v_day_off_a;

  -- Reminder follows (both directions), devices, logs, and deliveries.
  perform public.set_my_reminder_follow(v_member_b, true);
  perform public.register_reminder_device(v_member_a, v_device_a, 'ExpoPushToken[leave-a]', 'Asia/Manila');

  perform set_config('request.jwt.claim.sub', v_user_b::text, true);
  perform public.set_my_reminder_follow(v_member_a, true);
  perform public.register_reminder_device(v_member_b, v_device_b, 'ExpoPushToken[leave-b]', 'Asia/Manila');

  reset role;
  insert into private.reminder_log (recipient_id, subject_id, local_date, queued_at)
  values (v_member_a, v_member_b, '2026-12-20', now())
  returning id into v_reminder_ab;
  insert into private.reminder_log (recipient_id, subject_id, local_date, queued_at)
  values (v_member_b, v_member_a, '2026-12-20', now())
  returning id into v_reminder_ba;
  insert into private.reminder_deliveries (reminder_id, device_id, token)
  values
    (v_reminder_ab, v_device_a, 'ExpoPushToken[leave-a]'),
    (v_reminder_ba, v_device_b, 'ExpoPushToken[leave-b]');

  -- 1. Member A leaves Household 1 while Member B remains.
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  v_result := public.leave_household();
  if v_result <> jsonb_build_object('household_deleted', false) then
    raise exception 'Expected household_deleted=false while another member remains, got %', v_result;
  end if;

  reset role;
  -- Member A's data is completely deleted.
  if exists (select 1 from public.members where id = v_member_a)
    or exists (select 1 from public.periods where id = v_period_a)
    or exists (select 1 from public.period_days where period_id = v_period_a)
    or exists (select 1 from public.period_symptoms where period_id = v_period_a)
    or exists (select 1 from public.period_day_symptoms where period_id = v_period_a)
    or exists (select 1 from public.predictions where member_id = v_member_a)
    or exists (select 1 from private.reminder_follows where follower_id = v_member_a or followed_id = v_member_a)
    or exists (select 1 from private.reminder_devices where member_id = v_member_a)
    or exists (select 1 from private.reminder_log where recipient_id = v_member_a or subject_id = v_member_a)
    or exists (select 1 from private.reminder_deliveries where reminder_id in (v_reminder_ab, v_reminder_ba))
  then
    raise exception 'Leaving did not delete all of member A''s data';
  end if;

  -- Auth user remains so Alice stays signed in.
  if not exists (select 1 from auth.users where id = v_user_a) then
    raise exception 'Leaving must not delete auth.users';
  end if;

  -- Household 1, Member B, Member B's period (with audit refs cleared), and custom day off survive.
  if not exists (select 1 from public.households where id = v_household_1) then
    raise exception 'Household 1 must not be deleted while member B remains';
  end if;
  if not exists (select 1 from public.members where id = v_member_b) then
    raise exception 'Member B must remain in Household 1';
  end if;

  select logged_by_member_id, updated_by_member_id
  into v_logged_by, v_updated_by
  from public.periods
  where id = v_period_b;
  if not found then
    raise exception 'Member B''s period logged by member A must survive';
  end if;
  if v_logged_by is not null or v_updated_by is not null then
    raise exception 'Expected logged_by and updated_by to be cleared on member B''s period, got %, %', v_logged_by, v_updated_by;
  end if;
  if not exists (select 1 from public.predictions where member_id = v_member_b) then
    raise exception 'Member B''s predictions must survive';
  end if;

  select added_by_member_id into v_added_by
  from public.custom_days_off
  where id = v_day_off_a;
  if not found or v_added_by is not null then
    raise exception 'Custom day off added by member A must survive with added_by_member_id cleared';
  end if;

  -- 2. Caller can only remove themselves: member C leaving only removes C & Household 2.
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_user_c::text, true);
  v_result := public.leave_household();
  if v_result <> jsonb_build_object('household_deleted', true) then
    raise exception 'Expected household_deleted=true for last member C, got %', v_result;
  end if;

  reset role;
  if exists (select 1 from public.households where id = v_household_2)
    or exists (select 1 from public.members where id = v_member_c)
    or not exists (select 1 from public.households where id = v_household_1)
    or not exists (select 1 from public.members where id = v_member_b)
  then
    raise exception 'Member C leaving must delete only C and Household 2';
  end if;

  -- 3. Member B (last person in Household 1) leaves -> Household 1 and its custom days off are deleted.
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_user_b::text, true);
  v_result := public.leave_household();
  if v_result <> jsonb_build_object('household_deleted', true) then
    raise exception 'Expected household_deleted=true for last member B, got %', v_result;
  end if;

  reset role;
  if exists (select 1 from public.households where id = v_household_1)
    or exists (select 1 from public.members where id = v_member_b)
    or exists (select 1 from public.custom_days_off where id = v_day_off_a)
  then
    raise exception 'Expected last member leaving to delete the household and its custom days off';
  end if;

  -- Invite code of deleted household can no longer be previewed or joined.
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_user_a::text, true);
  begin
    perform public.preview_household_invite(v_code_1);
    raise exception 'Expected deleted household invite code to be invalid';
  exception when no_data_found then
    if sqlerrm <> 'invalid_invite_code' then raise; end if;
  end;

  -- 4. After leaving, Alice can create a new household again.
  v_signup_a := public.create_household('Fresh Family', 'Alice', 'Asia/Manila');
  if (v_signup_a->'household'->>'name') <> 'Fresh Family' then
    raise exception 'Expected Alice to be able to create a household after leaving';
  end if;
end;
$$;

rollback;
