-- Database-level tests for Issue #12: period_days, period_symptoms, save_period
-- atomicity/validation, household-scoped RLS, and anon denial.
-- Runs inside a rolled-back transaction so it leaves the database clean.

begin;

do $$
declare
  v_user_a1 uuid := '61111111-1111-1111-1111-111111111111';
  v_user_a2 uuid := '62222222-2222-2222-2222-222222222222';
  v_user_b1 uuid := '63333333-3333-3333-3333-333333333333';
  v_res jsonb;
  v_member_a1 uuid;
  v_member_a2 uuid;
  v_member_b1 uuid;
  v_code_a text;
  v_saved jsonb;
  v_period_id uuid;
  v_count integer;
  v_affected integer;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_user_a1, 'authenticated', 'authenticated', 'dl-a1@example.test', '{}', '{}', now(), now()),
    (v_user_a2, 'authenticated', 'authenticated', 'dl-a2@example.test', '{}', '{}', now(), now()),
    (v_user_b1, 'authenticated', 'authenticated', 'dl-b1@example.test', '{}', '{}', now(), now());

  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;

  v_res := public.create_household('Dee Family', 'Errol', 'Asia/Manila');
  v_member_a1 := (v_res->'member'->>'id')::uuid;
  v_code_a := v_res->'household'->>'invite_code';

  perform set_config('request.jwt.claim.sub', v_user_a2::text, true);
  v_res := public.join_household(v_code_a, 'Lyn', 'Asia/Manila');
  v_member_a2 := (v_res->'member'->>'id')::uuid;

  perform set_config('request.jwt.claim.sub', v_user_b1::text, true);
  v_res := public.create_household('Other Family', 'Sam', 'Asia/Manila');
  v_member_b1 := (v_res->'member'->>'id')::uuid;

  -- 1. user_a1 creates a period for user_a2 with flows, symptoms, and a note.
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  v_saved := public.save_period(
    null,
    v_member_a2,
    date '2026-12-09',
    date '2026-12-11',
    '  Busy month at work  ',
    '[{"date":"2026-12-11","flow":"light"},{"date":"2026-12-09","flow":"heavy"}]'::jsonb,
    array['Tired', 'Cramps', 'Cramps']
  );
  v_period_id := (v_saved->>'id')::uuid;

  if v_saved->>'note' <> 'Busy month at work' then
    raise exception 'Expected trimmed note, got %', v_saved->>'note';
  end if;
  if jsonb_array_length(v_saved->'period_days') <> 2 then
    raise exception 'Expected 2 period_days, got %', v_saved->'period_days';
  end if;
  if v_saved->'period_days'->0->>'date' <> '2026-12-09' or v_saved->'period_days'->0->>'flow' <> 'heavy' then
    raise exception 'Expected period_days ordered by date asc, got %', v_saved->'period_days';
  end if;
  if jsonb_array_length(v_saved->'period_symptoms') <> 2 then
    raise exception 'Expected 2 deduplicated period_symptoms, got %', v_saved->'period_symptoms';
  end if;
  if (v_saved->>'logged_by_member_id')::uuid <> v_member_a1 or (v_saved->>'updated_by_member_id')::uuid <> v_member_a1 then
    raise exception 'Expected audit fields to record Errol';
  end if;

  v_saved := public.save_period(v_period_id, v_member_a2, date '2026-12-09', date '2026-12-12');
  if v_saved->>'note' is distinct from 'Busy month at work'
    or jsonb_array_length(v_saved->'period_days') <> 2
    or jsonb_array_length(v_saved->'period_symptoms') <> 2 then
    raise exception 'Expected date-only RPC save to preserve existing details';
  end if;

  -- 2. user_a2 (same household) can update/replace/clear flows, symptoms, and note.
  perform set_config('request.jwt.claim.sub', v_user_a2::text, true);
  v_saved := public.save_period(
    v_period_id,
    v_member_a2,
    date '2026-12-09',
    date '2026-12-11',
    '   ',
    '[{"date":"2026-12-10","flow":"medium"}]'::jsonb,
    array[]::text[]
  );

  if v_saved->>'note' is not null then
    raise exception 'Expected blank note to clear to null, got %', v_saved->>'note';
  end if;
  if jsonb_array_length(v_saved->'period_days') <> 1 or v_saved->'period_days'->0->>'flow' <> 'medium' then
    raise exception 'Expected 1 updated period_day, got %', v_saved->'period_days';
  end if;
  if jsonb_array_length(v_saved->'period_symptoms') <> 0 then
    raise exception 'Expected 0 symptoms after clearing, got %', v_saved->'period_symptoms';
  end if;
  if (v_saved->>'logged_by_member_id')::uuid <> v_member_a1 or (v_saved->>'updated_by_member_id')::uuid <> v_member_a2 then
    raise exception 'Expected logged_by=Errol and updated_by=Lyn';
  end if;

  -- 3. Invalid flow rolls back atomically (no new period row created).
  begin
    perform public.save_period(
      null,
      v_member_a2,
      date '2026-11-01',
      date '2026-11-03',
      'Should roll back',
      '[{"date":"2026-11-01","flow":"extreme"}]'::jsonb,
      array['Cramps']
    );
    raise exception 'Expected check_violation for invalid flow';
  exception when check_violation then
    null;
  end;

  select count(*) into v_count from public.periods where start_date = date '2026-11-01';
  if v_count <> 0 then
    raise exception 'Expected atomic rollback on invalid flow, found % period(s)', v_count;
  end if;

  -- 4. Invalid symptom tag fails check constraint.
  begin
    insert into public.period_symptoms (period_id, tag) values (v_period_id, 'InvalidTag');
    raise exception 'Expected check_violation for invalid symptom tag';
  exception when check_violation then
    null;
  end;

  -- 5. Flow date outside period range is rejected by save_period.
  begin
    perform public.save_period(
      v_period_id,
      v_member_a2,
      date '2026-12-09',
      date '2026-12-11',
      null,
      '[{"date":"2026-12-15","flow":"light"}]'::jsonb,
      array[]::text[]
    );
    raise exception 'Expected invalid_parameter_value for out-of-range flow date';
  exception when invalid_parameter_value then
    null;
  end;

  if not exists (
    select 1 from public.period_days where period_id = v_period_id and flow = 'medium'
  ) then
    raise exception 'Expected failed edit to leave existing flow intact';
  end if;

  begin
    insert into public.period_days (period_id, date, flow)
    values (v_period_id, date '2026-12-08', 'light');
    raise exception 'Expected out-of-range direct insert to be rejected';
  exception when invalid_parameter_value then
    null;
  end;

  -- Legacy clients can still edit just the dates. Flow that remains inside the
  -- period is preserved, and an excluded day is removed.
  update public.periods set start_date = date '2026-12-10' where id = v_period_id;
  if not exists (select 1 from public.period_days where period_id = v_period_id) then
    raise exception 'Date-only edit removed flow still inside the period';
  end if;
  update public.periods set start_date = date '2026-12-11' where id = v_period_id;
  if exists (select 1 from public.period_days where period_id = v_period_id) then
    raise exception 'Date-only edit left flow outside the period';
  end if;
  insert into public.period_days (period_id, date, flow)
  values (v_period_id, date '2026-12-11', 'light');

  -- 6. user_b1 (outside Household A) cannot read or write Household A day logs.
  perform set_config('request.jwt.claim.sub', v_user_b1::text, true);

  select count(*) into v_count from public.period_days;
  if v_count <> 0 then
    raise exception 'RLS leak: user_b1 saw % period_days row(s)', v_count;
  end if;

  select count(*) into v_count from public.period_symptoms;
  if v_count <> 0 then
    raise exception 'RLS leak: user_b1 saw % period_symptoms row(s)', v_count;
  end if;

  begin
    insert into public.period_days (period_id, date, flow)
    values (v_period_id, date '2026-12-09', 'light');
    raise exception 'RLS leak: user_b1 inserted period_days for Household A';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into public.period_symptoms (period_id, tag)
    values (v_period_id, 'Cramps');
    raise exception 'RLS leak: user_b1 inserted period_symptoms for Household A';
  exception when insufficient_privilege then
    null;
  end;

  update public.period_days set flow = 'heavy' where period_id = v_period_id;
  get diagnostics v_affected = row_count;
  if v_affected <> 0 then
    raise exception 'RLS leak: user_b1 updated period_days for Household A';
  end if;

  delete from public.period_days where period_id = v_period_id;
  get diagnostics v_affected = row_count;
  if v_affected <> 0 then
    raise exception 'RLS leak: user_b1 deleted period_days for Household A';
  end if;

  begin
    perform public.update_period_day(v_period_id, date '2026-12-11', array[]::text[], true);
    raise exception 'Expected a different household to be refused when clearing the day';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.save_period(
      v_period_id,
      v_member_a2,
      date '2026-12-09',
      date '2026-12-11',
      'hijack',
      '[]'::jsonb,
      array[]::text[]
    );
    raise exception 'RLS leak: user_b1 called save_period on Household A period';
  exception when insufficient_privilege then
    null;
  end;

  -- user_b1 can still save for their own household without extras.
  v_saved := public.save_period(null, v_member_b1, date '2026-12-01', null);
  if jsonb_array_length(v_saved->'period_days') <> 0 or jsonb_array_length(v_saved->'period_symptoms') <> 0 then
    raise exception 'Expected empty day logs when omitted';
  end if;

  -- 7. Clear one date without touching other days, period details or undated tags.
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  update public.periods set end_date = date '2026-12-12', note = 'Keep this note' where id = v_period_id;
  insert into public.period_days (period_id, date, flow) values (v_period_id, date '2026-12-12', 'heavy');
  insert into public.period_symptoms (period_id, tag) values (v_period_id, 'Cramps');
  perform public.update_period_day(v_period_id, date '2026-12-11', array['Cramps']);
  perform public.update_period_day(v_period_id, date '2026-12-12', array['Cramps', 'Tired']);
  v_saved := public.save_period_with_day_symptoms(v_period_id, v_member_a2, date '2026-12-11', date '2026-12-12');
  if jsonb_array_length(v_saved->'period_day_symptoms') <> 3 then
    raise exception 'Expected period saves to return the dated symptoms';
  end if;

  perform public.update_period_day(v_period_id, date '2026-12-11', array[]::text[], true);
  if exists (select 1 from public.period_days where period_id = v_period_id and date = date '2026-12-11')
     or exists (select 1 from public.period_day_symptoms where period_id = v_period_id and date = date '2026-12-11') then
    raise exception 'Expected the selected date to be cleared';
  end if;
  if not exists (select 1 from public.period_days where period_id = v_period_id and date = date '2026-12-12' and flow = 'heavy')
     or (select count(*) from public.period_day_symptoms where period_id = v_period_id and date = date '2026-12-12') <> 2
     or not exists (select 1 from public.period_symptoms where period_id = v_period_id and tag = 'Cramps')
     or not exists (
       select 1 from public.periods where id = v_period_id and note = 'Keep this note'
       and start_date = date '2026-12-11' and end_date = date '2026-12-12'
     ) then
    raise exception 'Clear must preserve the rest of the period';
  end if;

  perform set_config('request.jwt.claim.sub', v_user_a2::text, true);
  if not exists (
    select 1 from jsonb_array_elements(public.export_my_period_data()) as entry
    where entry->>'id' = v_period_id::text and jsonb_array_length(entry->'period_day_symptoms') = 2
  ) then
    raise exception 'Expected the owner export to include both remaining dated symptoms';
  end if;

  -- 8. Deleting a period cascades to flow, dated symptoms and period-wide symptoms.
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  delete from public.periods where id = v_period_id;
  reset role;

  select count(*) into v_count from public.period_days where period_id = v_period_id;
  if v_count <> 0 then
    raise exception 'Expected cascade delete of period_days, found %', v_count;
  end if;
  select count(*) into v_count from public.period_symptoms where period_id = v_period_id;
  if v_count <> 0 then
    raise exception 'Expected cascade delete of period_symptoms, found %', v_count;
  end if;
  if exists (select 1 from public.period_day_symptoms where period_id = v_period_id) then
    raise exception 'Expected cascade delete of period_day_symptoms';
  end if;

  -- 9. anon role has zero access.
  set local role anon;
  begin
    perform count(*) from public.period_days;
    raise exception 'Expected permission denied for anon on period_days';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform count(*) from public.period_symptoms;
    raise exception 'Expected permission denied for anon on period_symptoms';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.save_period(null, v_member_a1, date '2026-12-01', null);
    raise exception 'Expected permission denied for anon on save_period';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

rollback;
