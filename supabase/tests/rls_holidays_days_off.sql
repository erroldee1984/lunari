-- Database-level tests for Issue #7: holiday import idempotency, holiday read access,
-- and custom days off audit fields + household RLS isolation.
-- Never touches the network: the Nager.Date HTTP call is exercised in production only;
-- these tests drive private.import_holidays_payload with fixed JSON.
-- Runs inside a rolled-back transaction so it leaves the database clean.

begin;

do $$
declare
  v_user_a1 uuid := '71111111-1111-1111-1111-111111111111';
  v_user_a2 uuid := '72222222-2222-2222-2222-222222222222';
  v_user_b1 uuid := '73333333-3333-3333-3333-333333333333';
  v_user_none uuid := '74444444-4444-4444-4444-444444444444';
  v_res_a1 jsonb;
  v_res_b1 jsonb;
  v_member_a1 uuid;
  v_household_a uuid;
  v_code_a text;
  v_day public.custom_days_off;
  v_count integer;
  v_affected integer;
  v_refresh jsonb;
  v_http_fn regprocedure;
begin
  -- 1. Importing a year inserts distinct holidays for that year only.
  v_count := private.import_holidays_payload('PH', 2031, '[
    {"date": "2031-01-01", "localName": "Bagong Taon", "name": "New Year''s Day", "countryCode": "PH"},
    {"date": "2031-12-25", "localName": "Pasko", "name": "Christmas Day", "countryCode": "PH"},
    {"date": "2031-12-25", "localName": "Pasko", "name": "Christmas Day", "countryCode": "PH"},
    {"date": "2031-12-30", "localName": "Araw ni Rizal", "name": "Rizal Day", "countryCode": "PH"},
    {"date": "2032-01-01", "localName": "Bagong Taon", "name": "Next year, ignored", "countryCode": "PH"}
  ]'::jsonb);
  if v_count <> 3 then
    raise exception 'Expected 3 distinct 2031 holidays imported, got %', v_count;
  end if;
  select count(*) into v_count from public.holidays where country = 'PH' and date between '2031-01-01' and '2031-12-31';
  if v_count <> 3 then
    raise exception 'Expected 3 stored 2031 holidays, got %', v_count;
  end if;

  -- 2. Re-importing is idempotent and removes holidays no longer listed for that year.
  perform private.import_holidays_payload('PH', 2031, '[
    {"date": "2031-01-01", "name": "New Year''s Day"},
    {"date": "2031-12-25", "name": "Christmas Day"},
    {"date": "2031-12-08", "name": "Feast of the Immaculate Conception"}
  ]'::jsonb);
  select count(*) into v_count from public.holidays where country = 'PH' and date between '2031-01-01' and '2031-12-31';
  if v_count <> 3 then
    raise exception 'Expected 3 holidays after re-import, got %', v_count;
  end if;
  if exists (select 1 from public.holidays where country = 'PH' and name = 'Rizal Day' and date = '2031-12-30') then
    raise exception 'Expected Rizal Day 2031 to be removed when no longer listed';
  end if;

  -- 3. An empty or unusable payload raises and keeps the existing rows.
  begin
    perform private.import_holidays_payload('PH', 2031, '[]'::jsonb);
    raise exception 'Expected holiday_import_empty for an empty payload';
  exception when others then
    if sqlerrm not like 'holiday_import_empty%' then raise; end if;
  end;
  select count(*) into v_count from public.holidays where country = 'PH' and date between '2031-01-01' and '2031-12-31';
  if v_count <> 3 then
    raise exception 'Expected a failed import to keep 3 holidays, got %', v_count;
  end if;

  -- Seed test users: two in household A, one in household B, one with no household.
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_user_a1, 'authenticated', 'authenticated', 'd-a1@example.test', '{}', '{}', now(), now()),
    (v_user_a2, 'authenticated', 'authenticated', 'd-a2@example.test', '{}', '{}', now(), now()),
    (v_user_b1, 'authenticated', 'authenticated', 'd-b1@example.test', '{}', '{}', now(), now()),
    (v_user_none, 'authenticated', 'authenticated', 'd-none@example.test', '{}', '{}', now(), now());

  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;

  v_res_a1 := public.create_household('Dee Family', 'Errol', 'Asia/Manila');
  v_member_a1 := (v_res_a1->'member'->>'id')::uuid;
  v_household_a := (v_res_a1->'household'->>'id')::uuid;
  v_code_a := v_res_a1->'household'->>'invite_code';

  perform set_config('request.jwt.claim.sub', v_user_a2::text, true);
  perform public.join_household(v_code_a, 'Lyn', 'Asia/Manila');

  perform set_config('request.jwt.claim.sub', v_user_b1::text, true);
  v_res_b1 := public.create_household('Other Family', 'Sam', 'Asia/Manila');

  -- 4. Members can read holidays but cannot write them or call the private importer.
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  select count(*) into v_count from public.holidays where country = 'PH' and date between '2031-01-01' and '2031-12-31';
  if v_count <> 3 then
    raise exception 'Expected members to read 3 holidays, got %', v_count;
  end if;
  begin
    insert into public.holidays (country, date, name) values ('PH', '2031-06-12', 'Fake holiday');
    raise exception 'Expected insufficient_privilege inserting a holiday';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.import_holidays_payload('PH', 2031, '[{"date": "2031-06-12", "name": "Fake"}]'::jsonb);
    raise exception 'Expected insufficient_privilege calling the private importer';
  exception when insufficient_privilege then null;
  end;

  -- 5. Refresh is refused for someone without a household (before any network call).
  perform set_config('request.jwt.claim.sub', v_user_none::text, true);
  begin
    perform public.refresh_holidays();
    raise exception 'Expected not_in_household for refresh_holidays without a household';
  exception when insufficient_privilege then null;
  end;

  -- 5b. A member's refresh right after an import reuses it (cooldown, no network call).
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  v_refresh := public.refresh_holidays();
  if (v_refresh->>'cached')::boolean is distinct from true or v_refresh->>'country' <> 'PH' then
    raise exception 'Expected a cached PH refresh during the cooldown, got %', v_refresh;
  end if;

  -- 5c. Client roles cannot call the http extension directly (only the importer can).
  for v_http_fn in
    select p.oid::regprocedure
    from pg_proc p
    join pg_depend d on d.objid = p.oid and d.deptype = 'e'
    join pg_extension e on e.oid = d.refobjid and e.extname = 'http'
  loop
    if has_schema_privilege('authenticated', 'private', 'usage')
       or has_schema_privilege('anon', 'private', 'usage')
       or (select pronamespace::regnamespace::text from pg_proc where oid = v_http_fn) <> 'private' then
      raise exception 'Expected % to be unreachable by client roles', v_http_fn;
    end if;
  end loop;

  -- 6. A member adds a custom day off; household and added_by are set server-side.
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  insert into public.custom_days_off (date, label)
  values ('2031-12-22', '  School break  ')
  returning * into v_day;
  if v_day.household_id <> v_household_a or v_day.added_by_member_id <> v_member_a1 or v_day.label <> 'School break' then
    raise exception 'Expected household A, added_by Errol and a trimmed label, got % % "%"',
      v_day.household_id, v_day.added_by_member_id, v_day.label;
  end if;

  -- 7. A client cannot choose the household or the author.
  begin
    insert into public.custom_days_off (household_id, date, label)
    values ((v_res_b1->'household'->>'id')::uuid, '2031-12-23', 'Sneaky');
    raise exception 'Expected insufficient_privilege setting household_id directly';
  exception when insufficient_privilege then null;
  end;

  -- 8. One custom day off per date per household.
  begin
    insert into public.custom_days_off (date, label) values ('2031-12-22', 'Duplicate');
    raise exception 'Expected unique_violation for a second day off on the same date';
  exception when unique_violation then null;
  end;

  -- 9. Empty labels are rejected.
  begin
    insert into public.custom_days_off (date, label) values ('2031-12-24', '   ');
    raise exception 'Expected check_violation for an empty label';
  exception when check_violation then null;
  end;

  -- 10. Another household cannot see or delete it.
  perform set_config('request.jwt.claim.sub', v_user_b1::text, true);
  select count(*) into v_count from public.custom_days_off;
  if v_count <> 0 then
    raise exception 'Expected household B to see 0 custom days off, got %', v_count;
  end if;
  delete from public.custom_days_off where id = v_day.id;
  get diagnostics v_affected = row_count;
  if v_affected <> 0 then
    raise exception 'Expected household B delete to affect 0 rows, got %', v_affected;
  end if;

  -- 11. Any member of the same household can see and remove it.
  perform set_config('request.jwt.claim.sub', v_user_a2::text, true);
  select count(*) into v_count from public.custom_days_off;
  if v_count <> 1 then
    raise exception 'Expected Lyn to see 1 custom day off, got %', v_count;
  end if;
  delete from public.custom_days_off where id = v_day.id;
  get diagnostics v_affected = row_count;
  if v_affected <> 1 then
    raise exception 'Expected Lyn to delete the custom day off, got % rows', v_affected;
  end if;

  reset role;
end;
$$;

rollback;
