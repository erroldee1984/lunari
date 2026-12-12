-- Database-level tests for Issue #3: periods table, audit fields, and RLS isolation.
-- Runs inside a rolled-back transaction so it leaves the database clean.

begin;

do $$
declare
  v_user_a1 uuid := '41111111-1111-1111-1111-111111111111';
  v_user_a2 uuid := '42222222-2222-2222-2222-222222222222';
  v_user_b1 uuid := '43333333-3333-3333-3333-333333333333';
  v_res_a1 jsonb;
  v_res_a2 jsonb;
  v_res_b1 jsonb;
  v_member_a1 uuid;
  v_member_a2 uuid;
  v_member_b1 uuid;
  v_code_a text;
  v_period public.periods;
  v_count integer;
  v_affected integer;
begin
  -- Seed three test auth users across two households.
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_user_a1, 'authenticated', 'authenticated', 'p-a1@example.test', '{}', '{}', now(), now()),
    (v_user_a2, 'authenticated', 'authenticated', 'p-a2@example.test', '{}', '{}', now(), now()),
    (v_user_b1, 'authenticated', 'authenticated', 'p-b1@example.test', '{}', '{}', now(), now());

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

  -- 1. user_a1 logs an ongoing period for user_a2 (another member in same household).
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  insert into public.periods (member_id, start_date, end_date)
  values (v_member_a2, date '2026-12-09', null)
  returning * into v_period;

  if v_period.logged_by_member_id <> v_member_a1 or v_period.updated_by_member_id <> v_member_a1 then
    raise exception 'Expected audit fields to record creator Errol, got logged_by=% updated_by=%',
      v_period.logged_by_member_id, v_period.updated_by_member_id;
  end if;

  -- 2. End date before start date must fail check constraint.
  begin
    insert into public.periods (member_id, start_date, end_date)
    values (v_member_a1, date '2026-12-10', date '2026-12-08');
    raise exception 'Expected check_violation when end_date < start_date';
  exception when check_violation then
    null;
  end;

  -- 3. user_a2 edits the period to fill in end_date; logged_by stays Errol, updated_by becomes Lyn.
  perform set_config('request.jwt.claim.sub', v_user_a2::text, true);
  update public.periods
  set end_date = date '2026-12-13'
  where id = v_period.id
  returning * into v_period;

  if v_period.end_date <> date '2026-12-13' then
    raise exception 'Expected end_date 2026-12-13, got %', v_period.end_date;
  end if;

  if v_period.logged_by_member_id <> v_member_a1 then
    raise exception 'Expected logged_by_member_id to remain Errol, got %', v_period.logged_by_member_id;
  end if;

  if v_period.updated_by_member_id <> v_member_a2 then
    raise exception 'Expected updated_by_member_id to become Lyn, got %', v_period.updated_by_member_id;
  end if;

  -- 4. user_b1 (outside Household A) cannot see, insert, update, or delete Household A periods.
  perform set_config('request.jwt.claim.sub', v_user_b1::text, true);

  select count(*) into v_count from public.periods;
  if v_count <> 0 then
    raise exception 'RLS leak: user_b1 saw % period(s) from Household A', v_count;
  end if;

  begin
    insert into public.periods (member_id, start_date, end_date)
    values (v_member_a2, date '2026-12-01', date '2026-12-05');
    raise exception 'RLS leak: user_b1 inserted period for Household A member';
  exception when insufficient_privilege then
    null;
  end;

  update public.periods set end_date = date '2026-12-15' where id = v_period.id;
  get diagnostics v_affected = row_count;
  if v_affected <> 0 then
    raise exception 'RLS leak: user_b1 updated Household A period';
  end if;

  delete from public.periods where id = v_period.id;
  get diagnostics v_affected = row_count;
  if v_affected <> 0 then
    raise exception 'RLS leak: user_b1 deleted Household A period';
  end if;

  -- user_b1 can still log for themselves in Household B.
  insert into public.periods (member_id, start_date, end_date)
  values (v_member_b1, date '2026-12-02', date '2026-12-06');

  select count(*) into v_count from public.periods;
  if v_count <> 1 then
    raise exception 'Expected user_b1 to see 1 own period, saw %', v_count;
  end if;

  -- 5. anon role has zero access to public.periods.
  reset role;
  set local role anon;
  begin
    perform count(*) from public.periods;
    raise exception 'Expected permission denied for anon on periods';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

rollback;
