-- Database-level tests for Issue #2: households, members, and row-level security.
-- Runs inside a rolled-back transaction so it leaves the database clean.

begin;

do $$
declare
  v_user_a1 uuid := '11111111-1111-1111-1111-111111111111';
  v_user_a2 uuid := '22222222-2222-2222-2222-222222222222';
  v_user_b1 uuid := '33333333-3333-3333-3333-333333333333';
  v_res_a1 jsonb;
  v_res_a2 jsonb;
  v_res_b1 jsonb;
  v_preview jsonb;
  v_code_a text;
  v_household_a uuid;
  v_household_b uuid;
  v_count integer;
  v_updated integer;
  v_name text;
  v_member_a1 uuid;
  v_member_a2 uuid;
begin
  -- Seed three test auth users.
  insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (v_user_a1, 'authenticated', 'authenticated', 'a1@example.test', '{}', '{}', now(), now()),
    (v_user_a2, 'authenticated', 'authenticated', 'a2@example.test', '{}', '{}', now(), now()),
    (v_user_b1, 'authenticated', 'authenticated', 'b1@example.test', '{}', '{}', now(), now());

  -- 1. user_a1 creates Household A.
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  set local role authenticated;

  begin
    perform public.create_household(E'\t' || chr(160), 'Errol', 'Asia/Manila');
    raise exception 'Expected blank household name to be refused';
  exception when invalid_parameter_value then
    if sqlerrm <> 'invalid_household_name' then raise; end if;
  end;
  begin
    perform public.create_household('Dee Family', chr(65279), 'Asia/Manila');
    raise exception 'Expected blank creator name to be refused';
  exception when invalid_parameter_value then
    if sqlerrm <> 'invalid_display_name' then raise; end if;
  end;

  v_res_a1 := public.create_household(E'\tDee Family\t', chr(160) || 'Errol' || chr(65279), 'Asia/Manila');
  if v_res_a1->'household'->>'name' <> 'Dee Family' or v_res_a1->'member'->>'display_name' <> 'Errol' then
    raise exception 'Expected trimmed creation names, got %', v_res_a1;
  end if;
  v_household_a := (v_res_a1->'household'->>'id')::uuid;
  v_member_a1 := (v_res_a1->'member'->>'id')::uuid;
  v_code_a := v_res_a1->'household'->>'invite_code';

  if v_code_a !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'Expected 6-character invite code, got %', v_code_a;
  end if;

  if (v_res_a1->'member'->>'color') <> 'berry' then
    raise exception 'Expected creator default colour berry, got %', v_res_a1->'member'->>'color';
  end if;

  -- One household per member: second create must fail.
  begin
    perform public.create_household('Second Household', 'Errol', 'Asia/Manila');
    raise exception 'Expected already_in_household error on duplicate create';
  exception when unique_violation then
    if sqlerrm <> 'already_in_household' then
      raise;
    end if;
  end;

  -- 2. user_a2 previews and joins Household A using the invite code.
  perform set_config('request.jwt.claim.sub', v_user_a2::text, true);
  v_preview := public.preview_household_invite(lower(v_code_a));
  if (v_preview->>'name') <> 'Dee Family' or (v_preview->>'member_count')::integer <> 1 then
    raise exception 'Unexpected invite preview: %', v_preview;
  end if;

  begin
    perform public.join_household(v_code_a, E'\t' || chr(160), 'Asia/Manila');
    raise exception 'Expected blank joining name to be refused';
  exception when invalid_parameter_value then
    if sqlerrm <> 'invalid_display_name' then raise; end if;
  end;
  v_res_a2 := public.join_household(v_code_a, E'\tLyn\t', 'Asia/Manila');
  if v_res_a2->'member'->>'display_name' <> 'Lyn' then
    raise exception 'Expected trimmed joining name, got %', v_res_a2;
  end if;
  v_member_a2 := (v_res_a2->'member'->>'id')::uuid;
  if (v_res_a2->'member'->>'color') <> 'plum' then
    raise exception 'Expected second member default colour plum, got %', v_res_a2->'member'->>'color';
  end if;

  -- Both members in Household A see each other.
  select count(*) into v_count from public.members;
  if v_count <> 2 then
    raise exception 'Expected user_a2 to see 2 members in Household A, saw %', v_count;
  end if;

  -- 3. user_b1 creates Household B.
  perform set_config('request.jwt.claim.sub', v_user_b1::text, true);
  v_res_b1 := public.create_household('Other Family', 'Sam', 'Asia/Manila');
  v_household_b := (v_res_b1->'household'->>'id')::uuid;

  if v_household_b = v_household_a then
    raise exception 'Expected distinct household IDs';
  end if;

  -- 4. RLS isolation: user_b1 cannot see Household A or its members.
  select count(*) into v_count from public.households where id = v_household_a;
  if v_count <> 0 then
    raise exception 'RLS leak: user_b1 saw Household A';
  end if;

  select count(*) into v_count from public.members where household_id = v_household_a;
  if v_count <> 0 then
    raise exception 'RLS leak: user_b1 saw Household A members';
  end if;

  -- user_b1 sees only their own household and member row.
  select count(*) into v_count from public.households;
  if v_count <> 1 then
    raise exception 'Expected user_b1 to see 1 household, saw %', v_count;
  end if;

  select count(*) into v_count from public.members;
  if v_count <> 1 then
    raise exception 'Expected user_b1 to see 1 member, saw %', v_count;
  end if;

  -- 5. RLS write isolation: user_b1 cannot update Household A or its members.
  update public.households set name = 'Hacked' where id = v_household_a;
  get diagnostics v_updated = row_count;
  if v_updated <> 0 then
    raise exception 'RLS leak: user_b1 updated Household A';
  end if;

  update public.members set display_name = 'Hacked' where household_id = v_household_a;
  get diagnostics v_updated = row_count;
  if v_updated <> 0 then
    raise exception 'RLS leak: user_b1 updated Household A member';
  end if;

  -- Direct insert into members must be rejected.
  begin
    insert into public.members (household_id, auth_user_id, display_name, color)
    values (v_household_a, v_user_b1, 'Intruder', 'teal');
    raise exception 'Expected permission denied on direct insert into members';
  exception when insufficient_privilege then
    null;
  end;

  -- 6. user_a1 still sees intact Household A and cannot see Household B.
  perform set_config('request.jwt.claim.sub', v_user_a1::text, true);
  select name into v_name from public.households where id = v_household_a;
  if v_name <> 'Dee Family' then
    raise exception 'Household A name was unexpectedly altered: %', v_name;
  end if;

  select count(*) into v_count from public.households where id = v_household_b;
  if v_count <> 0 then
    raise exception 'RLS leak: user_a1 saw Household B';
  end if;

  -- 7. A member can rename their household and themselves.
  perform set_config('request.jwt.claim.sub', v_user_a2::text, true);
  update public.households set name = '  Dee Home  ' where id = v_household_a returning name into v_name;
  if v_name is distinct from 'Dee Home' then
    raise exception 'Expected the household name to be saved and trimmed, got %', v_name;
  end if;

  update public.members set display_name = '  Lyn Dee  ' where id = v_member_a2 returning display_name into v_name;
  if v_name is distinct from 'Lyn Dee' then
    raise exception 'Expected the caller name to be saved and trimmed, got %', v_name;
  end if;

  begin
    update public.members set display_name = 'Wrong name' where id = v_member_a1;
    raise exception 'Expected changing another member name to be refused';
  exception when insufficient_privilege then
    null;
  end;

  -- Shared member fields retain the existing household permissions.
  update public.members set color = 'teal' where id = v_member_a1 and display_name = 'Errol';
  if not found then
    raise exception 'Expected to change the other member colour without changing their name';
  end if;

  begin
    update public.households set name = E' \t ' || chr(160) where id = v_household_a;
    raise exception 'Expected a whitespace-only household name to be refused';
  exception when check_violation then
    null;
  end;

  begin
    update public.members set display_name = chr(65279) where id = v_member_a2;
    raise exception 'Expected a blank display name to be refused';
  exception when check_violation then
    null;
  end;

  begin
    update public.members set display_name = repeat('x', 81) where id = v_member_a2;
    raise exception 'Expected a name longer than 80 characters to be refused';
  exception when check_violation then
    null;
  end;

  -- 8. anon role has no access to households, members, or household RPCs.
  reset role;
  set local role anon;
  begin
    perform count(*) from public.households;
    raise exception 'Expected permission denied for anon on households';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.preview_household_invite(v_code_a);
    raise exception 'Expected permission denied for anon on preview_household_invite';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

rollback;
