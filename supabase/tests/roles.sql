-- Database-level tests for Issue #46: Member and Planner roles.
-- Runs inside a rolled-back transaction so it leaves the database clean.

begin;

-- Runs one statement as a household member and reports 'ok:<rows>', or the
-- refusal's stable code ('detail', else the message).
create function pg_temp.attempt(p_user uuid, p_sql text)
returns text
language plpgsql
as $$
declare
  v_rows integer;
  v_detail text;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  begin
    set local role authenticated;
    execute p_sql;
    get diagnostics v_rows = row_count;
    reset role;
    return 'ok:' || v_rows;
  exception when others then
    reset role;
    get stacked diagnostics v_detail = pg_exception_detail;
    return coalesce(nullif(v_detail, ''), sqlerrm);
  end;
end;
$$;

create function pg_temp.expect(p_label text, p_got text, p_want text)
returns void
language plpgsql
as $$
begin
  if p_got is distinct from p_want then
    raise exception '%: expected %, got %', p_label, p_want, p_got;
  end if;
end;
$$;

do $$
declare
  v_alice_user uuid := 'a4600000-0000-0000-0000-000000000001';
  v_beth_user uuid := 'a4600000-0000-0000-0000-000000000002';
  v_pia_user uuid := 'a4600000-0000-0000-0000-000000000003';
  v_outside_user uuid := 'a4600000-0000-0000-0000-000000000004';
  v_household jsonb;
  v_code text;
  v_alice uuid;
  v_beth uuid;
  v_pia uuid;
  v_outside uuid;
  v_period uuid;
  v_pia_period uuid;
  v_day_off uuid;
  v_action record;
  v_before jsonb;
  v_after jsonb;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_alice_user, 'authenticated', 'authenticated', 'roles-a@example.test', '{}', '{}', now(), now()),
    (v_beth_user, 'authenticated', 'authenticated', 'roles-b@example.test', '{}', '{}', now(), now()),
    (v_pia_user, 'authenticated', 'authenticated', 'roles-p@example.test', '{}', '{}', now(), now()),
    (v_outside_user, 'authenticated', 'authenticated', 'roles-o@example.test', '{}', '{}', now(), now());

  -- The existing RPCs still work with their old arguments and give Members.
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  v_household := public.create_household('Roles test', 'Alice', 'Asia/Manila');
  v_code := v_household->'household'->>'invite_code';
  v_alice := (v_household->'member'->>'id')::uuid;
  perform pg_temp.expect('creator role', v_household->'member'->>'role', 'member');
  perform set_config('request.jwt.claim.sub', v_beth_user::text, true);
  v_household := public.join_household(v_code, 'Beth', 'Asia/Manila');
  v_beth := (v_household->'member'->>'id')::uuid;
  perform pg_temp.expect('joiner role', v_household->'member'->>'role', 'member');
  perform set_config('request.jwt.claim.sub', v_pia_user::text, true);
  v_pia := (public.join_household(v_code, 'Pia', 'Asia/Manila')->'member'->>'id')::uuid;
  perform set_config('request.jwt.claim.sub', v_outside_user::text, true);
  v_outside := (public.create_household('Elsewhere', 'Outside', 'Asia/Manila')->'member'->>'id')::uuid;

  -- Pia logged a period while still a Member; Alice has one with a full day log.
  perform set_config('request.jwt.claim.sub', v_pia_user::text, true);
  v_pia_period := (public.save_period(null, v_pia, '2026-11-01', '2026-11-04')->>'id')::uuid;
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  v_period := (public.save_period(null, v_alice, '2026-11-10', '2026-11-13', 'note',
    '[{"date":"2026-11-10","flow":"medium"}]', array['Cramps'])->>'id')::uuid;
  perform public.update_period_day(v_period, '2026-11-10', array['Headache'], false);

  -- Setting roles.
  perform pg_temp.expect('role is not directly writable',
    pg_temp.attempt(v_alice_user, format('update public.members set role = ''planner'' where id = %L', v_pia)),
    'permission denied for table members');
  perform pg_temp.expect('unknown role',
    pg_temp.attempt(v_alice_user, format('select public.set_member_role(%L, ''owner'')', v_pia)), 'invalid_role');
  perform pg_temp.expect('other household''s Member',
    pg_temp.attempt(v_alice_user, format('select public.set_member_role(%L, ''planner'')', v_outside)),
    'member_not_in_household');
  perform pg_temp.expect('outsider sets a role',
    pg_temp.attempt(v_outside_user, format('select public.set_member_role(%L, ''planner'')', v_pia)),
    'member_not_in_household');
  perform pg_temp.expect('Member makes someone a Planner',
    pg_temp.attempt(v_alice_user, format('select public.set_member_role(%L, ''planner'')', v_pia)), 'ok:1');
  perform pg_temp.expect('stored role', (select role from public.members where id = v_pia), 'planner');
  if has_function_privilege('anon', 'public.set_member_role(uuid, text)', 'execute') then
    raise exception 'Anonymous callers must not be able to set roles';
  end if;

  -- Every change a Planner is refused, each of which a Member can make. The
  -- Planner tries first, so nothing they are refused may alter the data.
  select jsonb_build_array(
    (select jsonb_agg(to_jsonb(p) order by p.id) from public.periods p),
    (select jsonb_agg(to_jsonb(d) order by d.period_id, d.date) from public.period_days d),
    (select jsonb_agg(to_jsonb(s) order by s.period_id, s.tag) from public.period_symptoms s),
    (select jsonb_agg(to_jsonb(s) order by s.period_id, s.date, s.tag) from public.period_day_symptoms s),
    (select jsonb_agg(to_jsonb(m) order by m.id) from public.members m)
  ) into v_before;

  create temporary table edits (id integer generated always as identity, label text, statement text) on commit drop;
  insert into edits (label, statement) values
    ('log a period', format('select public.save_period(null, %L, ''2026-10-01'', ''2026-10-04'')', v_beth)),
    ('log a period (current RPC)',
      format('select public.save_period_with_day_symptoms(null, %L, ''2026-09-01'', ''2026-09-04'')', v_beth)),
    ('insert a period', format('insert into public.periods (member_id, start_date) values (%L, ''2026-08-01'')', v_beth)),
    ('edit a period', format('select public.save_period(%L, %L, ''2026-11-10'', ''2026-11-14'')', v_period, v_alice)),
    ('edit a period (current RPC)',
      format('select public.save_period_with_day_symptoms(%L, %L, ''2026-11-10'', ''2026-11-15'')', v_period, v_alice)),
    ('update a period', format('update public.periods set note = ''x'' where id = %L', v_period)),
    ('edit a day', format('select public.update_period_day(%L, ''2026-11-10'', array[''Tired''], false)', v_period)),
    ('insert a flow', format('insert into public.period_days (period_id, date, flow) values (%L, ''2026-11-11'', ''light'')', v_period)),
    ('update a flow', format('update public.period_days set flow = ''heavy'' where period_id = %L and date = ''2026-11-10''', v_period)),
    ('delete a flow', format('delete from public.period_days where period_id = %L and date = ''2026-11-10''', v_period)),
    ('insert a symptom', format('insert into public.period_symptoms (period_id, tag) values (%L, ''Tired'')', v_period)),
    ('delete a symptom', format('delete from public.period_symptoms where period_id = %L and tag = ''Cramps''', v_period)),
    ('insert a dated symptom',
      format('insert into public.period_day_symptoms (period_id, date, tag) values (%L, ''2026-11-12'', ''Cramps'')', v_period)),
    ('delete a dated symptom', format('delete from public.period_day_symptoms where period_id = %L and date = ''2026-11-10''', v_period)),
    ('clear a day', format('select public.update_period_day(%L, ''2026-11-11'', array[]::text[], true)', v_period)),
    ('delete a period', format('delete from public.periods where id = %L', v_period)),
    ('Started today', format('select public.log_period_start_from_reminder(%L, current_date)', v_alice)),
    ('someone''s cycle length', format('update public.members set cycle_length = 30 where id = %L', v_beth)),
    ('a Planner''s cycle length', format('update public.members set cycle_length = 30 where id = %L', v_pia)),
    ('a period length', format('update public.members set period_length_override = 6 where id = %L', v_pia)),
    ('a colour', format('update public.members set color = ''teal'' where id = %L', v_pia)),
    ('a role', format('select public.set_member_role(%L, ''planner'')', v_beth)),
    ('a Planner''s own role', format('select public.set_member_role(%L, ''member'')', v_pia));

  for v_action in select * from edits order by id loop
    perform pg_temp.expect('Planner: ' || v_action.label,
      pg_temp.attempt(v_pia_user, v_action.statement), 'planner_view_only');
  end loop;

  select jsonb_build_array(
    (select jsonb_agg(to_jsonb(p) order by p.id) from public.periods p),
    (select jsonb_agg(to_jsonb(d) order by d.period_id, d.date) from public.period_days d),
    (select jsonb_agg(to_jsonb(s) order by s.period_id, s.tag) from public.period_symptoms s),
    (select jsonb_agg(to_jsonb(s) order by s.period_id, s.date, s.tag) from public.period_day_symptoms s),
    (select jsonb_agg(to_jsonb(m) order by m.id) from public.members m)
  ) into v_after;
  if v_before is distinct from v_after then
    raise exception 'A refused Planner action changed data';
  end if;

  for v_action in select * from edits order by id loop
    perform pg_temp.expect('Member: ' || v_action.label,
      pg_temp.attempt(v_alice_user, v_action.statement), 'ok:1');
  end loop;

  -- That loop left Beth a Planner and Pia a Member. Put them back.
  perform pg_temp.expect('Pia back to Planner',
    pg_temp.attempt(v_alice_user, format('select public.set_member_role(%L, ''planner'')', v_pia)), 'ok:1');

  -- Alice is now the only Member: she can be neither demoted nor leave.
  perform pg_temp.expect('demote the last Member',
    pg_temp.attempt(v_alice_user, format('select public.set_member_role(%L, ''planner'')', v_alice)), 'last_member');
  perform pg_temp.expect('last Member leaves',
    pg_temp.attempt(v_alice_user, 'select public.leave_household()'), 'last_member');
  perform pg_temp.expect('last Member''s role', (select role from public.members where id = v_alice), 'member');

  -- What a Planner can still do.
  perform pg_temp.expect('Planner reads periods',
    pg_temp.attempt(v_pia_user, format('select from public.periods where member_id = %L', v_alice)), 'ok:1');
  perform pg_temp.expect('Planner reads the household',
    pg_temp.attempt(v_pia_user, 'select from public.members'), 'ok:3');
  for v_action in
    select unnest(array['households', 'period_days', 'period_symptoms', 'period_day_symptoms', 'predictions', 'holidays']) as label
  loop
    if pg_temp.attempt(v_pia_user, format('select from public.%I', v_action.label))
      is distinct from pg_temp.attempt(v_alice_user, format('select from public.%I', v_action.label)) then
      raise exception 'A Planner and a Member read % differently', v_action.label;
    end if;
  end loop;
  perform pg_temp.expect('Planner renames the household',
    pg_temp.attempt(v_pia_user, 'update public.households set name = ''Renamed'''), 'ok:1');
  perform pg_temp.expect('Planner renames themselves',
    pg_temp.attempt(v_pia_user, format('update public.members set display_name = ''Pia P'' where id = %L', v_pia)), 'ok:1');
  perform pg_temp.expect('Planner renames someone else',
    pg_temp.attempt(v_pia_user, format('update public.members set display_name = ''X'' where id = %L', v_alice)),
    'cannot_rename_other_member');
  perform pg_temp.expect('Planner adds a day off',
    pg_temp.attempt(v_pia_user, 'insert into public.custom_days_off (date, label) values (''2026-12-28'', ''Trip'')'), 'ok:1');
  select id into v_day_off from public.custom_days_off where date = '2026-12-28' and added_by_member_id = v_pia;
  perform pg_temp.expect('Planner removes a day off',
    pg_temp.attempt(v_pia_user, format('delete from public.custom_days_off where id = %L', v_day_off)), 'ok:1');
  perform pg_temp.expect('Planner sets their reminder time',
    pg_temp.attempt(v_pia_user, 'select public.set_my_reminder_time(''07:15'')'), 'ok:1');
  perform pg_temp.expect('Planner follows a Member',
    pg_temp.attempt(v_pia_user, format('select public.set_my_reminder_follow(%L, true)', v_alice)), 'ok:1');
  perform pg_temp.expect('Planner registers a device in a new time zone',
    pg_temp.attempt(v_pia_user, format(
      'select public.register_reminder_device(%L, gen_random_uuid(), ''ExpoPushToken[roles]'', ''Asia/Tokyo'')', v_pia)), 'ok:1');
  perform set_config('request.jwt.claim.sub', v_pia_user::text, true);
  if jsonb_array_length(public.export_my_period_data()) <> 1 then
    raise exception 'A Planner''s export must include the period they logged as a Member';
  end if;
  perform pg_temp.expect('Planner deletes their own data',
    pg_temp.attempt(v_pia_user, 'select public.delete_my_period_data()'), 'ok:1');
  if exists (select from public.periods where id = v_pia_period) then
    raise exception 'A Planner''s own data was not deleted';
  end if;
  perform pg_temp.expect('Planner leaves', pg_temp.attempt(v_pia_user, 'select public.leave_household()'), 'ok:1');

  -- A Member can step down or leave once there is another Member.
  perform pg_temp.expect('Beth back to Member',
    pg_temp.attempt(v_alice_user, format('select public.set_member_role(%L, ''member'')', v_beth)), 'ok:1');
  perform pg_temp.expect('Member steps down',
    pg_temp.attempt(v_alice_user, format('select public.set_member_role(%L, ''planner'')', v_alice)), 'ok:1');
  perform pg_temp.expect('Beth is now the last Member',
    pg_temp.attempt(v_beth_user, 'select public.leave_household()'), 'last_member');
  perform pg_temp.expect('Beth promotes Alice',
    pg_temp.attempt(v_beth_user, format('select public.set_member_role(%L, ''member'')', v_alice)), 'ok:1');
  perform pg_temp.expect('Member leaves', pg_temp.attempt(v_beth_user, 'select public.leave_household()'), 'ok:1');
  perform pg_temp.expect('last person leaves', pg_temp.attempt(v_alice_user, 'select public.leave_household()'), 'ok:1');
end;
$$;

rollback;
