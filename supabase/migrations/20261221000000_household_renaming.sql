-- Keep the household RLS policies and the existing shared member fields.
create function private.apply_rename_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Match JavaScript trim() independently of the database locale.
  whitespace constant text := U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
  if tg_table_name = 'households' then
    new.name := btrim(new.name, whitespace);
  else
    if old.auth_user_id is distinct from auth.uid() then
      raise insufficient_privilege using message = 'cannot_rename_other_member';
    end if;
    new.display_name := btrim(new.display_name, whitespace);
  end if;
  return new;
end;
$$;

create trigger validate_household_rename
before update of name on public.households
for each row
when (old.name is distinct from new.name)
execute function private.apply_rename_update();

create trigger validate_member_rename
before update of display_name on public.members
for each row
when (old.display_name is distinct from new.display_name)
execute function private.apply_rename_update();

create or replace function public.create_household(
  p_household_name text,
  p_display_name text,
  p_timezone text default 'Asia/Manila'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_household_name text := btrim(coalesce(p_household_name, ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
  v_display_name text := btrim(coalesce(p_display_name, ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
  v_timezone text := coalesce(nullif(trim(p_timezone), ''), 'Asia/Manila');
  v_invite_code text;
  v_household public.households;
  v_member public.members;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if exists (select 1 from public.members m where m.auth_user_id = v_user_id) then
    raise exception 'already_in_household' using errcode = '23505';
  end if;

  if char_length(v_household_name) < 1 or char_length(v_household_name) > 80 then
    raise exception 'invalid_household_name' using errcode = '22023';
  end if;

  if char_length(v_display_name) < 1 or char_length(v_display_name) > 80 then
    raise exception 'invalid_display_name' using errcode = '22023';
  end if;

  v_invite_code := private.generate_invite_code();

  insert into public.households (name, invite_code)
  values (v_household_name, v_invite_code)
  returning * into v_household;

  insert into public.members (household_id, auth_user_id, display_name, color, timezone)
  values (v_household.id, v_user_id, v_display_name, 'berry', v_timezone)
  returning * into v_member;

  return jsonb_build_object(
    'household', to_jsonb(v_household),
    'member', to_jsonb(v_member)
  );
end;
$$;

create or replace function public.join_household(
  p_invite_code text,
  p_display_name text,
  p_timezone text default 'Asia/Manila'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_display_name text := btrim(coalesce(p_display_name, ''), U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
  v_timezone text := coalesce(nullif(trim(p_timezone), ''), 'Asia/Manila');
  v_household public.households;
  v_color text;
  v_member public.members;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if exists (select 1 from public.members m where m.auth_user_id = v_user_id) then
    raise exception 'already_in_household' using errcode = '23505';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'invalid_invite_code' using errcode = '22023';
  end if;

  if char_length(v_display_name) < 1 or char_length(v_display_name) > 80 then
    raise exception 'invalid_display_name' using errcode = '22023';
  end if;

  select * into v_household
  from public.households h
  where h.invite_code = v_code
  for update;

  if not found then
    raise exception 'invalid_invite_code' using errcode = 'P0002';
  end if;

  v_color := private.pick_default_member_color(v_household.id);
  if v_color is null then
    raise exception 'household_full' using errcode = '54000';
  end if;

  insert into public.members (household_id, auth_user_id, display_name, color, timezone)
  values (v_household.id, v_user_id, v_display_name, v_color, v_timezone)
  returning * into v_member;

  return jsonb_build_object(
    'household', to_jsonb(v_household),
    'member', to_jsonb(v_member)
  );
end;
$$;

