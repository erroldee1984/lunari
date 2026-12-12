-- Issue #2: households, members, row-level security, and atomic create/join RPCs.
--
-- Rules from docs/lunari-design.md:
--   * One household per member in v1 (members.auth_user_id is unique).
--   * Full household sharing: any member in a household can read/update their
--     household's members; data from other households is unreachable via RLS.
--   * Each member receives a distinct default colour from the 8-colour palette.
--   * RLS helper functions live in the `private` schema (not exposed to Data API).

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  invite_code text not null unique check (invite_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  holiday_country text not null default 'PH',
  created_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 80),
  color text not null check (color in ('berry', 'plum', 'lavender', 'teal', 'coral', 'gold', 'sky', 'sage')),
  cycle_length integer not null default 26 check (cycle_length between 15 and 60),
  period_length_override integer null check (period_length_override is null or period_length_override between 1 and 15),
  reminder_time time not null default '08:00',
  timezone text not null default 'Asia/Manila',
  created_at timestamptz not null default now(),
  unique (household_id, color)
);

create index members_household_id_idx on public.members (household_id);

-- Internal helpers (private schema, not exposed through the Data API).

create or replace function private.current_household_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.household_id
  from public.members m
  where m.auth_user_id = auth.uid()
  limit 1;
$$;

create or replace function private.generate_invite_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text;
  v_attempt integer;
  v_idx integer;
begin
  for v_attempt in 1..20 loop
    v_bytes := decode(md5(gen_random_uuid()::text), 'hex');
    v_code := '';
    for v_idx in 0..5 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, v_idx) & 31) + 1, 1);
    end loop;

    if not exists (select 1 from public.households h where h.invite_code = v_code) then
      return v_code;
    end if;
  end loop;

  raise exception 'invite_code_generation_failed';
end;
$$;

create or replace function private.pick_default_member_color(p_household_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_palette constant text[] := array['berry', 'plum', 'lavender', 'teal', 'coral', 'gold', 'sky', 'sage'];
  v_color text;
begin
  foreach v_color in array v_palette loop
    if not exists (
      select 1
      from public.members m
      where m.household_id = p_household_id
        and m.color = v_color
    ) then
      return v_color;
    end if;
  end loop;

  return null;
end;
$$;

-- Row-level security & least-privilege table grants.

alter table public.households enable row level security;
alter table public.members enable row level security;

revoke all on public.households from public, anon, authenticated;
revoke all on public.members from public, anon, authenticated;

grant select on public.households to authenticated;
grant update (name, holiday_country) on public.households to authenticated;

grant select on public.members to authenticated;
grant update (display_name, color, cycle_length, period_length_override, reminder_time, timezone)
  on public.members to authenticated;

create policy households_select_own
  on public.households
  for select
  to authenticated
  using (id = private.current_household_id());

create policy households_update_own
  on public.households
  for update
  to authenticated
  using (id = private.current_household_id())
  with check (id = private.current_household_id());

create policy members_select_household
  on public.members
  for select
  to authenticated
  using (household_id = private.current_household_id());

create policy members_update_household
  on public.members
  for update
  to authenticated
  using (household_id = private.current_household_id())
  with check (household_id = private.current_household_id());

-- Atomic RPCs for creating, previewing, and joining a household.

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
  v_household_name text := trim(coalesce(p_household_name, ''));
  v_display_name text := trim(coalesce(p_display_name, ''));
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

create or replace function public.preview_household_invite(p_invite_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_household public.households;
  v_member_count integer;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'invalid_invite_code' using errcode = '22023';
  end if;

  select * into v_household
  from public.households h
  where h.invite_code = v_code;

  if not found then
    raise exception 'invalid_invite_code' using errcode = 'P0002';
  end if;

  select count(*)::integer into v_member_count
  from public.members m
  where m.household_id = v_household.id;

  return jsonb_build_object(
    'id', v_household.id,
    'name', v_household.name,
    'member_count', v_member_count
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
  v_display_name text := trim(coalesce(p_display_name, ''));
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

revoke all on function public.create_household(text, text, text) from public, anon;
revoke all on function public.preview_household_invite(text) from public, anon;
revoke all on function public.join_household(text, text, text) from public, anon;

grant execute on function public.create_household(text, text, text) to authenticated;
grant execute on function public.preview_household_invite(text) to authenticated;
grant execute on function public.join_household(text, text, text) to authenticated;
