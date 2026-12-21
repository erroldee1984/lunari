begin;

do $$
declare
  v_user uuid := '71111111-1111-1111-1111-111111111111';
  v_housemate uuid := '72222222-2222-2222-2222-222222222222';
  v_nonmember uuid := '73333333-3333-3333-3333-333333333333';
  v_owner uuid;
  v_other uuid;
  v_signup jsonb;
  v_own_period uuid;
  v_other_period uuid;
  v_export jsonb;
  v_success text;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_user, 'authenticated', 'authenticated', 'rights-one@example.test', '{}', '{}', now(), now()),
    (v_housemate, 'authenticated', 'authenticated', 'rights-two@example.test', '{}', '{}', now(), now()),
    (v_nonmember, 'authenticated', 'authenticated', 'rights-three@example.test', '{}', '{}', now(), now());

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  v_signup := public.create_household('Data rights test', 'One', 'Asia/Manila');
  v_owner := (v_signup->'member'->>'id')::uuid;

  perform set_config('request.jwt.claim.sub', v_housemate::text, true);
  v_other := (public.join_household(v_signup->'household'->>'invite_code', 'Two', 'Asia/Manila')->'member'->>'id')::uuid;
  v_own_period := (public.save_period(null, v_owner, '2026-12-08', '2026-12-08', 'My note',
    '[{"date":"2026-12-08","flow":"heavy"}]', array['Tired'])->>'id')::uuid;

  perform set_config('request.jwt.claim.sub', v_user::text, true);
  v_other_period := (public.save_period(null, v_other, '2026-12-09', null, 'Housemate note',
    '[{"date":"2026-12-09","flow":"light"}]', array['Cramps'])->>'id')::uuid;
  v_export := public.export_my_period_data();
  if v_export is distinct from jsonb_build_array(jsonb_build_object(
    'id', v_own_period, 'start_date', '2026-12-08', 'end_date', '2026-12-08', 'note', 'My note',
    'period_days', '[{"date":"2026-12-08","flow":"heavy"}]'::jsonb,
    'period_symptoms', '[{"tag":"Tired"}]'::jsonb,
    'period_day_symptoms', '[]'::jsonb
  )) then
    raise exception 'Expected export to include only the caller''s period and its details';
  end if;

  reset role;
  insert into public.predictions (member_id, cycle_index, predicted_start, predicted_end, predictor, predictor_version)
  values (v_owner, 1, '2027-01-01', '2027-01-03', 'test-model', '1');
  perform private.record_backup_result(true);

  set local role authenticated;
  v_success := public.get_backup_status()->>'last_success_at';
  if v_success is null or public.get_backup_status()->>'last_attempt_succeeded' is distinct from 'true' then
    raise exception 'Expected the successful backup to be visible';
  end if;

  begin
    perform private.record_backup_result(false);
    raise exception 'A member could write backup status';
  exception when insufficient_privilege then null;
  end;

  perform public.delete_my_period_data();
  perform public.delete_my_period_data();
  if public.export_my_period_data() <> '[]'::jsonb then
    raise exception 'Expected an empty export after deletion';
  end if;
  if not exists (select from public.members where id = v_owner) then
    raise exception 'Deletion removed the household membership';
  end if;

  reset role;
  if exists (select from public.period_days where period_id = v_own_period)
    or exists (select from public.period_symptoms where period_id = v_own_period)
    or exists (select from public.predictions where member_id = v_owner) then
    raise exception 'Deletion left day logs or predictions behind';
  end if;
  if not exists (select from public.periods where id = v_other_period and note = 'Housemate note')
    or not exists (select from public.period_days where period_id = v_other_period and flow = 'light')
    or not exists (select from public.period_symptoms where period_id = v_other_period and tag = 'Cramps')
    or (select count(*) from public.predictions where member_id = v_other) <> 4 then
    raise exception 'Deletion affected another household member';
  end if;
  perform private.record_backup_result(false);

  set local role authenticated;
  if public.get_backup_status()->>'last_attempt_succeeded' is distinct from 'false'
    or public.get_backup_status()->>'last_success_at' is distinct from v_success then
    raise exception 'A failed run must preserve the last successful backup date';
  end if;

  reset role;
  update private.backup_status set last_success_at = now() - interval '9 days';
  set local role authenticated;
  if public.get_backup_status()->>'overdue' is distinct from 'true' then
    raise exception 'Expected a nine-day-old backup to be overdue';
  end if;

  perform set_config('request.jwt.claim.sub', v_nonmember::text, true);
  begin
    perform public.export_my_period_data();
    raise exception 'Nonmember export should fail';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_my_period_data();
    raise exception 'Nonmember deletion should fail';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.get_backup_status();
    raise exception 'Nonmember backup status should fail';
  exception when insufficient_privilege then null;
  end;

  reset role;
  set local role anon;
  if has_function_privilege(current_user, 'public.export_my_period_data()', 'execute')
    or has_function_privilege(current_user, 'public.delete_my_period_data()', 'execute')
    or has_function_privilege(current_user, 'public.get_backup_status()', 'execute') then
    raise exception 'Anonymous callers must not have access to data rights or backup status';
  end if;
end;
$$;

rollback;
