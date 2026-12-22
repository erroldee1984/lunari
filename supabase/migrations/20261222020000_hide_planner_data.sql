-- Issue #47: a Planner isn't tracked.
--
-- Rules from docs/household-roles-design.md (decisions 1, 4):
--   * While someone is a Planner their periods, day logs and predictions stay
--     stored but nobody can read, add to or change them, themselves included.
--   * No reminder is sent about a Planner, and nobody can start following one.
--     Existing follows are kept, so they work again after switching back.
--   * Switching back to Member shows everything again and recomputes their
--     predictions.
--   * export_my_period_data(), delete_my_period_data() and leave_household()
--     run as their owner, so they still reach the hidden data.
--
-- Filtering in the policies also covers app versions from before roles.

create function private.tracked_member_in_household(p_member_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select from public.members m
    where m.id = p_member_id
      and m.role = 'member'
      and m.household_id = private.current_household_id()
  );
$$;

-- Raises when the person is a Planner; otherwise true. A full sentence, because
-- app versions from before roles show it as it is.
create function private.require_tracked_member(p_member_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (
    select from public.members
    where id = p_member_id
      and household_id = private.current_household_id()
      and role = 'planner'
  ) then
    raise exception 'That person is a Planner, so their periods aren’t tracked.'
      using errcode = '42501', detail = 'planner_not_tracked';
  end if;
  return true;
end;
$$;

alter policy periods_select_household on public.periods
  using (private.tracked_member_in_household(member_id));
alter policy predictions_select_household on public.predictions
  using (private.tracked_member_in_household(member_id));

-- Logging for a Planner, or moving a period to one, is refused.
alter policy periods_insert_household on public.periods
  with check (
    private.member_in_current_household(member_id)
    and (select private.require_edit_access())
    and private.require_tracked_member(member_id)
  );
alter policy periods_update_household on public.periods
  using (
    private.tracked_member_in_household(member_id)
    and (select private.require_edit_access())
  )
  with check (
    private.member_in_current_household(member_id)
    and (select private.require_edit_access())
    and private.require_tracked_member(member_id)
  );
alter policy periods_delete_household on public.periods
  using (
    private.tracked_member_in_household(member_id)
    and (select private.require_edit_access())
  );

-- Every day-log policy uses this, so a Planner's day logs are hidden and fixed too.
create or replace function private.period_in_current_household(p_period_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.periods p
    where p.id = p_period_id
      and private.tracked_member_in_household(p.member_id)
  );
$$;

create trigger members_role_recompute_predictions_trigger
  after update of role on public.members
  for each row
  when (old.role = 'planner' and new.role = 'member')
  execute function private.trg_members_recompute_predictions();

-- Unchanged from 20261218020000_reminder_push.sql except that Planners are never
-- the subject. Sending rechecks this, so a queued reminder is dropped as well.
create or replace function private.due_reminders(p_now timestamptz)
returns table (recipient_id uuid, subject_id uuid, local_date date, body text)
language sql
stable
set search_path = ''
as $$
  with recipients as (
    select m.id, m.household_id, m.reminder_time,
      p_now at time zone coalesce(tz.name, 'Asia/Manila') as local_now
    from public.members m
    left join pg_catalog.pg_timezone_names tz on tz.name = m.timezone
    where exists (select from private.reminder_devices d where d.member_id = m.id)
  ), subscriptions as (
    select r.*, r.id as subject_id from recipients r
    union all
    select r.*, f.followed_id
    from recipients r join private.reminder_follows f on f.follower_id = r.id
  )
  select s.id, subject.id, s.local_now::date,
    private.reminder_body(case when s.id = subject.id then 'Your period'
      else subject.display_name || '''s period' end, p.estimate, s.local_now::date)
  from subscriptions s
  join public.members subject on subject.id = s.subject_id and subject.household_id = s.household_id
    and subject.role = 'member'
  join lateral (
    select l.id from public.periods l where l.member_id = subject.id
    order by l.start_date desc, l.created_at desc, l.id limit 1
  ) latest on true
  join lateral (
    -- Fixed cycle v1 moves overdue predictions forward, retaining days_late.
    select (predicted_start - days_late) as estimate
    from public.predictions where member_id = subject.id and cycle_index = 1
      and is_active and based_on_period_id = latest.id
    order by computed_at desc, id limit 1
  ) p on true
  where s.local_now::time >= s.reminder_time and p.estimate <= s.local_now::date + 3;
$$;

-- Unchanged from 20261218020000_reminder_push.sql except that a Planner cannot be
-- followed. Unfollowing one still works.
create or replace function public.set_my_reminder_follow(p_followed_id uuid, p_follow boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
begin
  if v_member is null or p_followed_id is null or p_followed_id = v_member
    or p_follow is null or not private.member_in_current_household(p_followed_id) then
    raise exception 'invalid_reminder_follow' using errcode = '42501';
  end if;

  if p_follow then
    perform private.require_tracked_member(p_followed_id);
    insert into private.reminder_follows (follower_id, followed_id)
    values (v_member, p_followed_id) on conflict do nothing;
  else
    delete from private.reminder_follows where follower_id = v_member and followed_id = p_followed_id;
  end if;
end;
$$;

-- Unchanged from 20261222010000_roles.sql except for the tracked check. It runs as
-- its owner, so the periods policies do not apply inside it.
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
  perform private.require_tracked_member(p_member_id);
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
