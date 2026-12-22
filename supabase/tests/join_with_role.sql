-- Database-level tests for Issue #48: choosing a role when joining.
-- Runs inside a rolled-back transaction so it leaves the database clean.

begin;

-- Runs one statement as a signed-in person and reports 'ok', or the refusal's message.
create function pg_temp.attempt(p_user uuid, p_sql text)
returns text
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  set local role authenticated;
  execute p_sql;
  reset role;
  return 'ok';
exception when others then
  reset role;
  return sqlerrm;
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
  v_creator uuid := 'a4800000-0000-0000-0000-000000000001';
  v_old_app uuid := 'a4800000-0000-0000-0000-000000000002';
  v_tracks uuid := 'a4800000-0000-0000-0000-000000000003';
  v_plans uuid := 'a4800000-0000-0000-0000-000000000004';
  v_refused uuid := 'a4800000-0000-0000-0000-000000000005';
  v_result jsonb;
  v_code text;
  v_household uuid;
  v_role text;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select id, 'authenticated', 'authenticated', 'join-' || right(id::text, 1) || '@example.test', '{}', '{}', now(), now()
  from unnest(array[v_creator, v_old_app, v_tracks, v_plans, v_refused]) as id;

  perform set_config('request.jwt.claim.sub', v_creator::text, true);
  v_result := public.create_household('Join test', 'Creator', 'Asia/Manila');
  v_code := v_result->'household'->>'invite_code';
  v_household := (v_result->'household'->>'id')::uuid;
  perform pg_temp.expect('creator', v_result->'member'->>'role', 'member');

  -- App versions from before roles send these three named arguments.
  perform pg_temp.expect('old call', pg_temp.attempt(v_old_app, format(
    'select public.join_household(p_invite_code => %L, p_display_name => ''Old'', p_timezone => ''Asia/Tokyo'')', v_code)), 'ok');
  if not exists (
    select from public.members
    where auth_user_id = v_old_app and household_id = v_household
      and role = 'member' and display_name = 'Old' and timezone = 'Asia/Tokyo'
  ) then
    raise exception 'The old join call must still make a Member with the given name and time zone';
  end if;

  -- Only the two roles are accepted, and a refusal joins nobody.
  foreach v_role in array array['owner', 'Planner', '', null] loop
    perform pg_temp.expect('role ' || coalesce(v_role, 'null'), pg_temp.attempt(v_refused, format(
      'select public.join_household_with_role(%L, ''Refused'', %L)', v_code, v_role)), 'invalid_role');
  end loop;
  if exists (select from public.members where auth_user_id = v_refused) then
    raise exception 'A refused role must not join the household';
  end if;

  perform pg_temp.expect('join as Member', pg_temp.attempt(v_tracks, format(
    'select public.join_household_with_role(%L, ''Tracks'', ''member'', ''Asia/Manila'')', v_code)), 'ok');
  perform pg_temp.expect('join as Planner', pg_temp.attempt(v_plans, format(
    'select public.join_household_with_role(%L, ''  Plans  '', ''planner'', ''Asia/Manila'')', lower(v_code))), 'ok');
  perform pg_temp.expect('Member role', (select role from public.members where auth_user_id = v_tracks), 'member');
  perform pg_temp.expect('Planner role', (select role from public.members where auth_user_id = v_plans), 'planner');
  perform pg_temp.expect('trimmed name', (select display_name from public.members where auth_user_id = v_plans), 'Plans');

  -- The new call keeps the old one's checks.
  perform pg_temp.expect('one household each', pg_temp.attempt(v_plans, format(
    'select public.join_household_with_role(%L, ''Again'', ''member'')', v_code)), 'already_in_household');
  perform pg_temp.expect('bad code', pg_temp.attempt(v_refused,
    'select public.join_household_with_role(''nope'', ''Refused'', ''planner'')'), 'invalid_invite_code');
  perform pg_temp.expect('blank name', pg_temp.attempt(v_refused, format(
    'select public.join_household_with_role(%L, ''  '', ''planner'')', v_code)), 'invalid_display_name');
  perform pg_temp.expect('signed out', pg_temp.attempt(null, format(
    'select public.join_household_with_role(%L, ''Nobody'', ''planner'')', v_code)), 'not_authenticated');

  -- Someone who joined as a Planner is view-only and can't promote themselves; a Member can.
  perform pg_temp.expect('Planner sets own role', pg_temp.attempt(v_plans, format(
    'select public.set_member_role(%L, ''member'')', (select id from public.members where auth_user_id = v_plans))),
    'You’re a Planner in this household, so you can view this but not change it.');
  perform pg_temp.expect('Member changes it later', pg_temp.attempt(v_creator, format(
    'select public.set_member_role(%L, ''member'')', (select id from public.members where auth_user_id = v_plans))), 'ok');
  perform pg_temp.expect('changed role', (select role from public.members where auth_user_id = v_plans), 'member');
end;
$$;

do $$
begin
  if has_function_privilege('anon', 'public.join_household_with_role(text, text, text, text)', 'execute')
    or has_function_privilege('anon', 'public.join_household(text, text, text)', 'execute') then
    raise exception 'Signed-out callers must not be able to run the join functions';
  end if;
end;
$$;

rollback;
