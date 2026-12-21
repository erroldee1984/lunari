-- Database-level tests for Issue #4: predictions table, triggers, Fixed cycle v1 math,
-- and read-only household-scoped RLS.
-- Runs inside a rolled-back transaction so it leaves the database clean.

begin;

do $$
declare
  v_user_a1 uuid := '51111111-1111-1111-1111-111111111111';
  v_user_a2 uuid := '52222222-2222-2222-2222-222222222222';
  v_user_b1 uuid := '53333333-3333-3333-3333-333333333333';
  v_res_a1 jsonb;
  v_res_a2 jsonb;
  v_res_b1 jsonb;
  v_member_a1 uuid;
  v_member_a2 uuid;
  v_member_b1 uuid;
  v_code_a text;
  v_period_id uuid;
  v_previous_period_id uuid;
  v_pred1 public.predictions;
  v_pred2 public.predictions;
  v_count integer;
  v_expected_start date;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_user_a1, 'authenticated', 'authenticated', 'pred-a1@example.test', '{}', '{}', now(), now()),
    (v_user_a2, 'authenticated', 'authenticated', 'pred-a2@example.test', '{}', '{}', now(), now()),
    (v_user_b1, 'authenticated', 'authenticated', 'pred-b1@example.test', '{}', '{}', now(), now());

  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;

  v_res_a1 := public.create_household('Dee Family', 'Errol', 'Asia/Manila');
  v_member_a1 := (v_res_a1->'member'->>'id')::uuid;
  v_code_a := v_res_a1->'household'->>'invite_code';

  perform set_config('request.jwt.claim.sub', v_user_a2::text, true);
  v_res_a2 := public.join_household(v_code_a, 'Lyn', 'Asia/Manila');
  v_member_a2 := (v_res_a2->'member'->>'id')::uuid;

  perform set_config('request.jwt.claim.sub', v_user_b1::text, true);
  v_res_b1 := public.create_household('Other Family', 'Sam', 'Asia/Manila');
  v_member_b1 := (v_res_b1->'member'->>'id')::uuid;

  -- 1. Logging a recent period for Lyn triggers 4 active fixed-cycle/v1 predictions.
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  insert into public.periods (member_id, start_date, end_date)
  values (v_member_a2, current_date - 4, current_date)
  returning id into v_period_id;

  select count(*) into v_count
  from public.predictions
  where member_id = v_member_a2
    and predictor = 'fixed-cycle'
    and predictor_version = 'v1'
    and is_active = true;

  if v_count <> 4 then
    raise exception 'Expected 4 active predictions after logging period, got %', v_count;
  end if;

  select * into v_pred1
  from public.predictions
  where member_id = v_member_a2 and cycle_index = 1;

  v_expected_start := (current_date - 4) + 26;
  if v_pred1.predicted_start <> v_expected_start
     or v_pred1.predicted_end <> (v_expected_start + 4)
     or v_pred1.buffer_before_days <> 1
     or v_pred1.buffer_after_days <> 1
     or v_pred1.based_on_period_id <> v_period_id then
    raise exception 'Unexpected cycle 1 prediction: %', row_to_json(v_pred1);
  end if;

  -- 2. Editing Lyn's cycle_length to 28 recomputes predictions automatically.
  update public.members set cycle_length = 28 where id = v_member_a2;

  select * into v_pred1 from public.predictions where member_id = v_member_a2 and cycle_index = 1;
  select * into v_pred2 from public.predictions where member_id = v_member_a2 and cycle_index = 2;

  v_expected_start := (current_date - 4) + 28;
  if v_pred1.predicted_start <> v_expected_start or v_pred2.predicted_start <> (v_expected_start + 28) then
    raise exception 'Expected 28-day spacing after cycle_length update, got % and %',
      v_pred1.predicted_start, v_pred2.predicted_start;
  end if;

  -- 3. Authenticated clients cannot directly write to public.predictions.
  begin
    insert into public.predictions (member_id, cycle_index, predicted_start, predicted_end, predictor, predictor_version)
    values (v_member_a1, 1, current_date + 10, current_date + 14, 'client-spoof', 'v1');
    raise exception 'Expected permission denied on direct insert into predictions';
  exception when insufficient_privilege then
    null;
  end;

  -- 4. RLS isolation: user_b1 in Household B sees 0 rows of Household A's predictions.
  perform set_config('request.jwt.claim.sub', v_user_b1::text, true);
  select count(*) into v_count from public.predictions;
  if v_count <> 0 then
    raise exception 'RLS leak: user_b1 saw % prediction(s) from Household A', v_count;
  end if;

  -- 5. Deleting the latest entry recalculates predictions using the remaining period.
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  insert into public.periods (member_id, start_date, end_date)
  values (v_member_a2, current_date - 13, current_date - 9)
  returning id into v_previous_period_id;

  delete from public.periods where id = v_period_id;
  select * into v_pred1 from public.predictions where member_id = v_member_a2 and cycle_index = 1;
  if v_pred1.based_on_period_id is distinct from v_previous_period_id
     or v_pred1.predicted_start is distinct from (current_date - 13 + 28) then
    raise exception 'Expected predictions based on the remaining period, got %', row_to_json(v_pred1);
  end if;

  delete from public.periods where id = v_previous_period_id;
  select count(*) into v_count from public.predictions where member_id = v_member_a2;
  if v_count <> 0 then
    raise exception 'Expected 0 predictions after deleting all periods, got %', v_count;
  end if;

  -- 6. anon has no access to public.predictions.
  reset role;
  set local role anon;
  begin
    perform count(*) from public.predictions;
    raise exception 'Expected permission denied for anon on predictions';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

rollback;
