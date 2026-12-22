-- Issue #46: Member and Planner roles, enforced.
--
-- Rules from docs/household-roles-design.md (decisions 1, 3, 5; Q6, Q9):
--   * Everyone already in a household, and everyone who joins through the
--     existing RPCs, is a Member.
--   * A Planner is view-only. Only Members log, edit or delete periods and day
--     logs, change cycle settings and colours, set roles, or answer Started
--     today. Planners can still rename themselves and the household, manage
--     custom days off, set their own reminder time and follows, leave, and
--     export or delete their own data.
--   * A household always keeps at least one Member while anyone is in it.
--
-- Refusals raise a full sentence as the message, because app versions from
-- before roles show it as it is. `detail` carries the stable code.

alter table public.members
  add column role text not null default 'member' check (role in ('member', 'planner'));

comment on column public.members.role is
  'member: full access, periods tracked. planner: view-only. Changed only through set_member_role().';

-- Raises when the caller is a Planner; otherwise true. Household membership is
-- checked separately by each policy or function that uses this.
create function private.require_edit_access()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (select from public.members where auth_user_id = auth.uid() and role = 'planner') then
    raise exception 'You’re a Planner in this household, so you can view this but not change it.'
      using errcode = '42501', detail = 'planner_view_only';
  end if;
  return true;
end;
$$;

-- The raise lives in the policies so that an update or delete is refused aloud
-- rather than silently matching no rows. The select policies are unchanged.
alter policy periods_insert_household on public.periods
  with check (private.member_in_current_household(member_id) and (select private.require_edit_access()));
alter policy periods_update_household on public.periods
  using (private.member_in_current_household(member_id) and (select private.require_edit_access()))
  with check (private.member_in_current_household(member_id) and (select private.require_edit_access()));
alter policy periods_delete_household on public.periods
  using (private.member_in_current_household(member_id) and (select private.require_edit_access()));

alter policy period_days_insert_household on public.period_days
  with check (private.period_in_current_household(period_id) and (select private.require_edit_access()));
alter policy period_days_update_household on public.period_days
  using (private.period_in_current_household(period_id) and (select private.require_edit_access()))
  with check (private.period_in_current_household(period_id) and (select private.require_edit_access()));
alter policy period_days_delete_household on public.period_days
  using (private.period_in_current_household(period_id) and (select private.require_edit_access()));

alter policy period_symptoms_insert_household on public.period_symptoms
  with check (private.period_in_current_household(period_id) and (select private.require_edit_access()));
alter policy period_symptoms_delete_household on public.period_symptoms
  using (private.period_in_current_household(period_id) and (select private.require_edit_access()));

alter policy period_day_symptoms_insert_household on public.period_day_symptoms
  with check (private.period_in_current_household(period_id) and (select private.require_edit_access()));
alter policy period_day_symptoms_delete_household on public.period_day_symptoms
  using (private.period_in_current_household(period_id) and (select private.require_edit_access()));

-- A members row mixes a Planner's own name with settings only Members change,
-- so this is a trigger rather than a policy. The rename trigger already keeps
-- names to their owner, and reminder settings are written only through RPCs.
create function private.check_member_settings_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_edit_access();
  return new;
end;
$$;

create trigger check_member_settings
before update of cycle_length, period_length_override, color on public.members
for each row
when (
  old.cycle_length is distinct from new.cycle_length
  or old.period_length_override is distinct from new.period_length_override
  or old.color is distinct from new.color
)
execute function private.check_member_settings_update();

create function public.set_member_role(p_member_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid := private.current_household_id();
begin
  if v_household_id is null then
    raise exception 'not_in_household' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('member', 'planner') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;

  -- Role changes and leaving take the same lock, so two at once cannot each
  -- count the other as the remaining Member. The checks come after it.
  perform 1 from public.households where id = v_household_id for update;

  if private.current_household_id() is distinct from v_household_id then
    raise exception 'not_in_household' using errcode = '42501';
  end if;
  perform private.require_edit_access();
  if not exists (select from public.members where id = p_member_id and household_id = v_household_id) then
    raise exception 'member_not_in_household' using errcode = '42501';
  end if;
  if p_role = 'planner' and not exists (
    select from public.members
    where household_id = v_household_id and role = 'member' and id <> p_member_id
  ) then
    raise exception 'A household needs at least one Member. Make someone else a Member first.'
      using errcode = '23514', detail = 'last_member';
  end if;

  update public.members set role = p_role where id = p_member_id;
end;
$$;

revoke all on function public.set_member_role(uuid, text) from public, anon, authenticated;
grant execute on function public.set_member_role(uuid, text) to authenticated;

-- Unchanged from 20261222000000_leave_household.sql except that the last Member
-- cannot leave while Planners remain.
create or replace function public.leave_household()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_member public.members;
  v_remaining_members integer;
  v_household_deleted boolean := false;
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select * into v_member
  from public.members
  where auth_user_id = v_user_id;

  if not found then
    raise exception 'not_in_household' using errcode = '42501';
  end if;

  -- Serialize concurrent leaves, joins and role changes on the same household.
  perform 1
  from public.households
  where id = v_member.household_id
  for update;

  select * into v_member
  from public.members
  where id = v_member.id
    and auth_user_id = v_user_id;

  if not found then
    raise exception 'not_in_household' using errcode = '42501';
  end if;

  select count(*) into v_remaining_members
  from public.members
  where household_id = v_member.household_id
    and id <> v_member.id;

  if v_remaining_members > 0 and v_member.role = 'member' and not exists (
    select from public.members
    where household_id = v_member.household_id and role = 'member' and id <> v_member.id
  ) then
    raise exception 'You’re the only Member here. Make someone else a Member before you leave.'
      using errcode = '23514', detail = 'last_member';
  end if;

  delete from public.members
  where id = v_member.id;

  if v_remaining_members = 0 then
    delete from public.households
    where id = v_member.household_id;
    v_household_deleted := true;
  end if;

  return jsonb_build_object('household_deleted', v_household_deleted);
end;
$$;

-- Unchanged from 20261219000000_notification_actions.sql except for the role check.
-- It runs as its owner, so the periods policies do not apply inside it.
create or replace function public.log_period_start_from_reminder(p_member_id uuid, p_start_date date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.current_member_id();
  v_name text;
  v_period_id uuid;
  v_start date;
  v_already boolean := true;
begin
  if v_actor is null then
    raise exception 'not_in_household' using errcode = '42501';
  end if;
  perform private.require_edit_access();
  -- The date is the tapper's local today; allow for any time zone's offset.
  if p_start_date is null or p_start_date not between current_date - 1 and current_date + 1 then
    raise exception 'invalid_start_date' using errcode = '22023';
  end if;
  if not private.member_in_current_household(p_member_id) then
    raise exception 'member_not_in_household' using errcode = '42501';
  end if;
  select display_name into v_name from public.members where id = p_member_id;

  -- Several recipients can answer the same reminder at once.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('lunari-reminder-start:' || p_member_id::text));

  -- A start logged in the last 10 days (or a day ahead, from a recipient in a
  -- later time zone) means this reminder is stale or was already answered.
  select id, start_date into v_period_id, v_start
  from public.periods
  where member_id = p_member_id and start_date between p_start_date - 10 and p_start_date + 1
  order by start_date desc, created_at desc
  limit 1;

  if v_period_id is null then
    select (saved->>'id')::uuid, (saved->>'start_date')::date into v_period_id, v_start
    from public.save_period(null, p_member_id, p_start_date, null) as saved;
    v_already := false;
  end if;

  return jsonb_build_object(
    'period_id', v_period_id,
    'start_date', v_start,
    'already_logged', v_already,
    'member_name', v_name,
    'is_self', p_member_id = v_actor
  );
end;
$$;
