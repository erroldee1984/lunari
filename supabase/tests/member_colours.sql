-- Database-level tests for Issue #6: member colours.
-- Anyone in a household can change anyone's colour; colours stay unique within a
-- household; new members get the first free colour. Runs in a rolled-back transaction.

begin;

do $$
declare
  v_user_a1 uuid := '61111111-1111-1111-1111-111111111111';
  v_user_a2 uuid := '62222222-2222-2222-2222-222222222222';
  v_user_a3 uuid := '63333333-3333-3333-3333-333333333333';
  v_user_b1 uuid := '64444444-4444-4444-4444-444444444444';
  v_res jsonb;
  v_code_a text;
  v_member_a1 uuid;
  v_member_a2 uuid;
  v_member_b1 uuid;
  v_color text;
  v_updated integer;
begin
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_user_a1, 'authenticated', 'authenticated', 'c-a1@example.test', '{}', '{}', now(), now()),
    (v_user_a2, 'authenticated', 'authenticated', 'c-a2@example.test', '{}', '{}', now(), now()),
    (v_user_a3, 'authenticated', 'authenticated', 'c-a3@example.test', '{}', '{}', now(), now()),
    (v_user_b1, 'authenticated', 'authenticated', 'c-b1@example.test', '{}', '{}', now(), now());

  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;

  -- Household A: Errol (berry) and Lyn (plum).
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  v_res := public.create_household('Dee Family', 'Errol', 'Asia/Manila');
  v_code_a := v_res->'household'->>'invite_code';
  v_member_a1 := (v_res->'member'->>'id')::uuid;

  perform set_config('request.jwt.claim.sub', v_user_a2::text, true);
  v_res := public.join_household(v_code_a, 'Lyn', 'Asia/Manila');
  v_member_a2 := (v_res->'member'->>'id')::uuid;

  -- Household B: Sam (berry, the same colour as Errol in another household).
  perform set_config('request.jwt.claim.sub', v_user_b1::text, true);
  v_res := public.create_household('Other Family', 'Sam', 'Asia/Manila');
  v_member_b1 := (v_res->'member'->>'id')::uuid;
  if (v_res->'member'->>'color') <> 'berry' then
    raise exception 'Colours should be unique per household only; Sam got %', v_res->'member'->>'color';
  end if;

  -- 1. Errol changes Lyn's colour to Teal.
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  update public.members set color = 'teal' where id = v_member_a2;
  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'Expected Errol to change Lyn''s colour, updated % rows', v_updated;
  end if;
  select color into v_color from public.members where id = v_member_a2;
  if v_color <> 'teal' then
    raise exception 'Expected Lyn to be teal, got %', v_color;
  end if;

  -- 2. A colour another household member uses is rejected.
  begin
    update public.members set color = 'berry' where id = v_member_a2;
    raise exception 'Expected unique_violation when Lyn takes Errol''s berry';
  exception when unique_violation then
    null;
  end;

  -- 3. Only the 8 palette colours are allowed.
  begin
    update public.members set color = 'pink' where id = v_member_a2;
    raise exception 'Expected check_violation for a colour outside the palette';
  exception when check_violation then
    null;
  end;

  -- 4. Nobody outside the household can change a member's colour.
  perform set_config('request.jwt.claim.sub', v_user_b1::text, true);
  update public.members set color = 'gold' where id = v_member_a1;
  get diagnostics v_updated = row_count;
  if v_updated <> 0 then
    raise exception 'RLS leak: Sam changed Errol''s colour';
  end if;

  -- 5. A new member gets the first free colour: plum was freed when Lyn moved to teal.
  perform set_config('request.jwt.claim.sub', v_user_a3::text, true);
  v_res := public.join_household(v_code_a, 'Dani', 'Asia/Manila');
  if (v_res->'member'->>'color') <> 'plum' then
    raise exception 'Expected Dani to get the first free colour plum, got %', v_res->'member'->>'color';
  end if;

  -- The change is stored on the member, so everyone in the household reads it.
  select color into v_color from public.members where id = v_member_a2;
  if v_color <> 'teal' then
    raise exception 'Expected Dani to see Lyn as teal, got %', v_color;
  end if;
end;
$$;

rollback;
