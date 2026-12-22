-- Database-level tests for Issue #47: a Planner's tracked data is hidden, not deleted.
-- Runs inside a rolled-back transaction so it leaves the database clean.

begin;

-- What a signed-in person can read about someone, as [periods, flows, symptoms,
-- dated symptoms, predictions].
create function pg_temp.visible(p_user uuid, p_member uuid, p_period uuid)
returns integer[]
language plpgsql
as $$
declare
  v_counts integer[];
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  set local role authenticated;
  select array[
    (select count(*) from public.periods where member_id = p_member),
    (select count(*) from public.period_days where period_id = p_period),
    (select count(*) from public.period_symptoms where period_id = p_period),
    (select count(*) from public.period_day_symptoms where period_id = p_period),
    (select count(*) from public.predictions where member_id = p_member)
  ]::integer[] into v_counts;
  reset role;
  return v_counts;
end;
$$;

-- Runs a statement as someone and returns 'ok:<rows>' or the refusal's code.
create function pg_temp.attempt(p_user uuid, p_sql text)
returns text
language plpgsql
as $$
declare
  v_rows integer;
  v_detail text;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  set local role authenticated;
  execute p_sql;
  get diagnostics v_rows = row_count;
  reset role;
  return 'ok:' || v_rows;
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return coalesce(nullif(v_detail, ''), sqlerrm);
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
  v_alice_user uuid := 'a4700000-0000-0000-0000-000000000001';
  v_beth_user uuid := 'a4700000-0000-0000-0000-000000000002';
  v_carol_user uuid := 'a4700000-0000-0000-0000-000000000003';
  v_dana_user uuid := 'a4700000-0000-0000-0000-000000000004';
  v_household jsonb;
  v_other_household jsonb;
  v_alice uuid;
  v_beth uuid;
  v_other_planner uuid;
  v_alice_period uuid;
  v_period uuid;
  v_now timestamptz := now();
  v_action record;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_alice_user, 'authenticated', 'authenticated', 'track-a@example.test', '{}', '{}', now(), now()),
    (v_beth_user, 'authenticated', 'authenticated', 'track-b@example.test', '{}', '{}', now(), now()),
    (v_carol_user, 'authenticated', 'authenticated', 'track-c@example.test', '{}', '{}', now(), now()),
    (v_dana_user, 'authenticated', 'authenticated', 'track-d@example.test', '{}', '{}', now(), now());

  perform set_config('request.jwt.claim.sub', v_carol_user::text, true);
  v_other_household := public.create_household('Other tracking test', 'Carol', 'UTC');
  perform set_config('request.jwt.claim.sub', v_dana_user::text, true);
  v_other_planner := (public.join_household(v_other_household->'household'->>'invite_code', 'Dana', 'UTC')->'member'->>'id')::uuid;
  perform set_config('request.jwt.claim.sub', v_carol_user::text, true);
  perform public.set_member_role(v_other_planner, 'planner');

  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  v_household := public.create_household('Tracking test', 'Alice', 'UTC');
  v_alice := (v_household->'member'->>'id')::uuid;
  perform set_config('request.jwt.claim.sub', v_beth_user::text, true);
  v_beth := (public.join_household(v_household->'household'->>'invite_code', 'Beth', 'UTC')->'member'->>'id')::uuid;

  -- Beth's last period makes her next one overdue, so reminders are due.
  v_period := (public.save_period(null, v_beth, current_date - 30, current_date - 26, 'note',
    jsonb_build_array(jsonb_build_object('date', current_date - 30, 'flow', 'medium')), array['Cramps'])->>'id')::uuid;
  perform public.update_period_day(v_period, current_date - 30, array['Headache'], false);
  perform public.register_reminder_device(v_beth, gen_random_uuid(), 'ExpoPushToken[trackb]', 'UTC');
  perform public.set_my_reminder_time('00:00');
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  v_alice_period := (public.save_period(null, v_alice, current_date - 30, current_date - 26)->>'id')::uuid;
  perform public.register_reminder_device(v_alice, gen_random_uuid(), 'ExpoPushToken[tracka]', 'UTC');
  perform public.set_my_reminder_time('00:00');
  perform public.set_my_reminder_follow(v_beth, true);

  perform pg_temp.expect('Alice sees Beth the Member',
    pg_temp.visible(v_alice_user, v_beth, v_period)::text, '{1,1,1,1,4}');
  perform pg_temp.expect('reminders about Beth the Member',
    (select count(*) from private.due_reminders(v_now) where subject_id = v_beth)::text, '2');

  -- Beth becomes a Planner: nobody sees her data, and it is all still stored.
  perform public.set_member_role(v_beth, 'planner');
  perform pg_temp.expect('Alice sees Beth the Planner',
    pg_temp.visible(v_alice_user, v_beth, v_period)::text, '{0,0,0,0,0}');
  perform pg_temp.expect('Beth sees herself as a Planner',
    pg_temp.visible(v_beth_user, v_beth, v_period)::text, '{0,0,0,0,0}');
  perform pg_temp.expect('Beth still sees Alice',
    pg_temp.visible(v_beth_user, v_alice, v_alice_period)::text, '{1,0,0,0,4}');
  if not exists (select from public.periods where id = v_period and note = 'note')
    or not exists (select from public.period_days where period_id = v_period)
    or not exists (select from public.period_symptoms where period_id = v_period)
    or not exists (select from public.period_day_symptoms where period_id = v_period) then
    raise exception 'Becoming a Planner must not delete anything';
  end if;

  -- No reminders about her to anyone, but she still gets reminders about Alice.
  perform pg_temp.expect('reminders about Beth the Planner',
    (select count(*) from private.due_reminders(v_now) where subject_id = v_beth)::text, '0');
  perform pg_temp.expect('Beth follows Alice',
    pg_temp.attempt(v_beth_user, format('select public.set_my_reminder_follow(%L, true)', v_alice)), 'ok:1');
  perform pg_temp.expect('reminders about Alice',
    (select count(*) from private.due_reminders(v_now) where subject_id = v_alice)::text, '2');

  -- A Member can't add to or change a Planner's data.
  for v_action in select * from (values
    ('log', format('select public.save_period(null, %L, current_date, null)', v_beth), 'planner_not_tracked'),
    ('insert', format('insert into public.periods (member_id, start_date) values (%L, current_date)', v_beth), 'planner_not_tracked'),
    ('insert for foreign Planner', format('insert into public.periods (member_id, start_date) values (%L, current_date)', v_other_planner), 'new row violates row-level security policy for table "periods"'),
    ('move a period', format('select public.save_period(%L, %L, current_date - 30, null)', v_alice_period, v_beth), 'planner_not_tracked'),
    ('Started today', format('select public.log_period_start_from_reminder(%L, current_date)', v_beth), 'planner_not_tracked'),
    ('follow', format('select public.set_my_reminder_follow(%L, true)', v_beth), 'planner_not_tracked'),
    ('edit', format('select public.save_period(%L, %L, current_date - 30, null)', v_period, v_beth), 'period_not_found'),
    ('edit a day', format('select public.update_period_day(%L, current_date - 30, array[]::text[], true)', v_period), 'period_day_not_found'),
    ('delete', format('delete from public.periods where id = %L', v_period), 'ok:0'),
    ('delete a flow', format('delete from public.period_days where period_id = %L', v_period), 'ok:0')
  ) as t(label, statement, want) loop
    perform pg_temp.expect(v_action.label, pg_temp.attempt(v_alice_user, v_action.statement), v_action.want);
  end loop;

  begin
    perform pg_temp.expect('unqualified update',
      pg_temp.attempt(v_alice_user, format('update public.periods set member_id = %L', v_alice)), 'ok:1');
    if not exists (select from public.periods where id = v_period and member_id = v_beth) then
      raise exception 'Unqualified update changed the Planner''s hidden period';
    end if;
    perform pg_temp.expect('unqualified delete',
      pg_temp.attempt(v_alice_user, 'delete from public.periods'), 'ok:1');
    if not exists (select from public.periods where id = v_period) then
      raise exception 'Unqualified delete removed the Planner''s hidden period';
    end if;
    raise exception using errcode = 'P0099', message = 'rollback';
  exception when sqlstate 'P0099' then
    null;
  end;

  -- Her own export still includes it.
  perform set_config('request.jwt.claim.sub', v_beth_user::text, true);
  perform pg_temp.expect('hidden export', public.export_my_period_data()->0->>'id', v_period::text);

  -- Switching back restores everything, with predictions recomputed.
  update public.predictions set predicted_start = '2000-01-01', predicted_end = '2000-01-05' where member_id = v_beth;
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  perform public.set_member_role(v_beth, 'member');
  perform pg_temp.expect('Alice sees Beth again',
    pg_temp.visible(v_alice_user, v_beth, v_period)::text, '{1,1,1,1,4}');
  if exists (select from public.predictions where member_id = v_beth and predicted_start < current_date) then
    raise exception 'Switching back did not recompute predictions';
  end if;
  perform pg_temp.expect('reminders and follow resume',
    (select count(*) from private.due_reminders(v_now) where subject_id = v_beth)::text, '2');

  -- A Planner can still delete the hidden data, and leaving deletes it.
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  perform public.set_member_role(v_beth, 'planner');
  perform pg_temp.expect('unfollow a Planner',
    pg_temp.attempt(v_alice_user, format('select public.set_my_reminder_follow(%L, false)', v_beth)), 'ok:1');
  perform pg_temp.expect('delete hidden data',
    pg_temp.attempt(v_beth_user, 'select public.delete_my_period_data()'), 'ok:1');
  if exists (select from public.periods where member_id = v_beth)
    or exists (select from public.predictions where member_id = v_beth) then
    raise exception 'Delete my data left hidden data behind';
  end if;
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  perform public.set_member_role(v_beth, 'member');
  v_period := (public.save_period(null, v_beth, current_date - 5, current_date - 2)->>'id')::uuid;
  perform public.set_member_role(v_beth, 'planner');
  perform pg_temp.expect('leave as a Planner', pg_temp.attempt(v_beth_user, 'select public.leave_household()'), 'ok:1');
  if exists (select from public.periods where id = v_period) then
    raise exception 'Leaving left hidden data behind';
  end if;
end;
$$;

rollback;
