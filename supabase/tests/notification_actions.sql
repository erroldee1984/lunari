begin;

do $$
declare
  v_alice_user uuid := 'a1000000-0000-0000-0000-000000000011';
  v_beth_user uuid := 'b1000000-0000-0000-0000-000000000011';
  v_outside_user uuid := 'c1000000-0000-0000-0000-000000000011';
  v_alice uuid;
  v_beth uuid;
  v_household jsonb;
  v_result jsonb;
  v_again jsonb;
  v_period public.periods;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_alice_user, 'authenticated', 'authenticated', 'actions-a@example.test', '{}', '{}', now(), now()),
    (v_beth_user, 'authenticated', 'authenticated', 'actions-b@example.test', '{}', '{}', now(), now()),
    (v_outside_user, 'authenticated', 'authenticated', 'actions-c@example.test', '{}', '{}', now(), now());

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_outside_user::text, true);
  perform public.create_household('Another household', 'Outside', 'Asia/Manila');
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  v_household := public.create_household('Actions test', 'Alice', 'Asia/Manila');
  v_alice := (v_household->'member'->>'id')::uuid;
  perform set_config('request.jwt.claim.sub', v_beth_user::text, true);
  v_beth := (public.join_household(v_household->'household'->>'invite_code', 'Beth', 'Asia/Manila')->'member'->>'id')::uuid;

  -- An earlier cycle, so a reminder would be due before the tap.
  perform public.save_period(null, v_alice, current_date - 30, current_date - 26);

  -- Beth answers "Started today" on a reminder about Alice.
  v_result := public.log_period_start_from_reminder(v_alice, current_date);
  if (v_result->>'already_logged')::boolean or (v_result->>'is_self')::boolean
    or v_result->>'member_name' <> 'Alice' then
    raise exception 'Unexpected result for a new start: %', v_result;
  end if;
  select * into v_period from public.periods where id = (v_result->>'period_id')::uuid;
  if v_period.member_id <> v_alice or v_period.start_date <> current_date or v_period.end_date is not null then
    raise exception 'Started today did not log an open start dated today';
  end if;
  if v_period.logged_by_member_id <> v_beth then
    raise exception 'The start does not record who tapped it';
  end if;
  if not exists (
    select from public.predictions where member_id = v_alice and cycle_index = 1
      and is_active and based_on_period_id = v_period.id and predicted_start > current_date + 3
  ) then
    raise exception 'Predictions did not move past the reminder window';
  end if;

  -- Alice answers the same reminder a moment later, a day ahead in her zone.
  perform set_config('request.jwt.claim.sub', v_alice_user::text, true);
  v_again := public.log_period_start_from_reminder(v_alice, current_date + 1);
  if not (v_again->>'already_logged')::boolean or v_again->>'period_id' <> v_result->>'period_id'
    or not (v_again->>'is_self')::boolean then
    raise exception 'A second answer did not reuse the logged start: %', v_again;
  end if;
  if (select count(*) from public.periods where member_id = v_alice) <> 2 then
    raise exception 'A second answer created a duplicate period';
  end if;

  begin
    perform public.log_period_start_from_reminder(v_alice, current_date - 5);
    raise exception 'A date outside today was accepted';
  exception when invalid_parameter_value then null;
  end;

  perform set_config('request.jwt.claim.sub', v_outside_user::text, true);
  begin
    perform public.log_period_start_from_reminder(v_alice, current_date);
    raise exception 'Another household logged Alice''s period';
  exception when insufficient_privilege then null;
  end;

  set local role anon;
  if has_function_privilege(current_user, 'public.log_period_start_from_reminder(uuid,date)', 'execute') then
    raise exception 'Anonymous callers can log a start from a reminder';
  end if;
end;
$$;

rollback;
