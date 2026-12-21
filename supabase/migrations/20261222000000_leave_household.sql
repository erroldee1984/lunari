-- Issue #45: Leave the household.
--
-- Rules from docs/household-roles-design.md (decision 2, routine choice Q9):
--   * Leaving deletes the caller's member row and cascades to their periods,
--     day logs, predictions, reminder follows (both directions), reminder
--     devices, reminder logs, and reminder deliveries.
--   * Other members' periods that the leaver logged or last edited stay, with
--     logged_by_member_id and updated_by_member_id set to NULL. Custom days
--     off they added stay, with added_by_member_id set to NULL.
--   * If the caller is the last person in the household, the household row is
--     deleted too (cascading to its custom days off and freeing its invite
--     code).
--   * The caller's auth.users row stays intact so they land on onboarding and
--     can create or join a household again.
--   * One atomic security-definer RPC with no parameters so a caller can only
--     remove themselves.

create or replace function private.periods_set_audit_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_member_id uuid := private.current_member_id();
begin
  -- Allow ON DELETE SET NULL referential actions to clear audit references
  -- when a departed member row has already been deleted.
  if tg_op = 'UPDATE'
    and new.member_id = old.member_id
    and new.start_date = old.start_date
    and new.end_date is not distinct from old.end_date
    and new.note is not distinct from old.note
    and new.created_at = old.created_at
    and (
      new.logged_by_member_id is distinct from old.logged_by_member_id
      or new.updated_by_member_id is distinct from old.updated_by_member_id
    )
    and (
      new.logged_by_member_id is not distinct from old.logged_by_member_id
      or (
        new.logged_by_member_id is null
        and not exists (select 1 from public.members m where m.id = old.logged_by_member_id)
      )
    )
    and (
      new.updated_by_member_id is not distinct from old.updated_by_member_id
      or (
        new.updated_by_member_id is null
        and not exists (select 1 from public.members m where m.id = old.updated_by_member_id)
      )
    )
  then
    new.updated_at := old.updated_at;
    return new;
  end if;

  if v_actor_member_id is null then
    raise exception 'not_in_household' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    new.logged_by_member_id := v_actor_member_id;
    new.updated_by_member_id := v_actor_member_id;
    new.created_at := now();
    new.updated_at := now();
  elsif tg_op = 'UPDATE' then
    new.logged_by_member_id := old.logged_by_member_id;
    new.created_at := old.created_at;
    new.updated_by_member_id := v_actor_member_id;
    new.updated_at := now();
  end if;

  return new;
end;
$$;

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

  -- Serialize concurrent leaves and joins on the same household.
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

revoke all on function public.leave_household() from public, anon;
grant execute on function public.leave_household() to authenticated;
