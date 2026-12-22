-- Issue #48: choose a role when joining (docs/household-roles-design.md, Q5).
--
-- A new name rather than an overload: every argument is text, so a second
-- join_household would make calls that pass the time zone by position ambiguous.

-- Same as join_household from 20261221000000_household_renaming.sql, plus the role.
create function public.join_household_with_role(
  p_invite_code text,
  p_display_name text,
  p_role text,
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

  if p_role is null or p_role not in ('member', 'planner') then
    raise exception 'invalid_role' using errcode = '22023';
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

  insert into public.members (household_id, auth_user_id, display_name, role, color, timezone)
  values (v_household.id, v_user_id, v_display_name, p_role, v_color, v_timezone)
  returning * into v_member;

  return jsonb_build_object(
    'household', to_jsonb(v_household),
    'member', to_jsonb(v_member)
  );
end;
$$;

revoke all on function public.join_household_with_role(text, text, text, text) from public, anon, authenticated;
grant execute on function public.join_household_with_role(text, text, text, text) to authenticated;

-- App versions from before this choice still call join_household. It keeps its
-- signature and grants, and always makes a Member.
create or replace function public.join_household(
  p_invite_code text,
  p_display_name text,
  p_timezone text default 'Asia/Manila'
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.join_household_with_role(p_invite_code, p_display_name, 'member', p_timezone);
$$;

comment on column public.members.role is
  'member: full access, periods tracked. planner: view-only. Chosen in join_household_with_role(), then changed only through set_member_role().';
