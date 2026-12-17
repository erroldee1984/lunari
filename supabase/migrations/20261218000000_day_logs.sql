-- Issue #12: Day logs (period_days for daily flow, period_symptoms for tags),
-- household-scoped RLS, and an atomic save_period RPC for saving a period with
-- its optional note, daily flows, and symptoms in one transaction.
--
-- Rules from docs/lunari-design.md (Q20, Q22):
--   * Every member of a household can view and edit flow, symptoms, and notes
--     for any period in that household.
--   * Nobody outside the household (or anon) can read or write any day log.
--   * Flow intensity per day is optional: 'light', 'medium', or 'heavy'.
--   * Symptom tags are stored per period and match the prototype vocabulary.
--   * Updating a period's note, flows, or symptoms through save_period updates
--     updated_by_member_id and updated_at on the parent period row.

create table public.period_days (
  period_id uuid not null references public.periods(id) on delete cascade,
  date date not null,
  flow text not null constraint period_days_flow_check check (flow in ('light', 'medium', 'heavy')),
  primary key (period_id, date)
);

create table public.period_symptoms (
  period_id uuid not null references public.periods(id) on delete cascade,
  tag text not null constraint period_symptoms_tag_check check (
    tag in ('Cramps', 'Headache', 'Bloating', 'Tired', 'Mood swings', 'Back pain', 'Acne')
  ),
  primary key (period_id, tag)
);

-- Private RLS helper (not exposed through the Data API).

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
      and private.member_in_current_household(p.member_id)
  );
$$;

-- Row-level security & least-privilege grants.

alter table public.period_days enable row level security;
alter table public.period_symptoms enable row level security;

revoke all on public.period_days from public, anon, authenticated;
revoke all on public.period_symptoms from public, anon, authenticated;

grant select, insert, update, delete on public.period_days to authenticated;
grant select, insert, delete on public.period_symptoms to authenticated;
grant select on public.period_days, public.period_symptoms to service_role;

create policy period_days_select_household
  on public.period_days
  for select
  to authenticated
  using (private.period_in_current_household(period_id));

create policy period_days_insert_household
  on public.period_days
  for insert
  to authenticated
  with check (private.period_in_current_household(period_id));

create policy period_days_update_household
  on public.period_days
  for update
  to authenticated
  using (private.period_in_current_household(period_id))
  with check (private.period_in_current_household(period_id));

create policy period_days_delete_household
  on public.period_days
  for delete
  to authenticated
  using (private.period_in_current_household(period_id));

create policy period_symptoms_select_household
  on public.period_symptoms
  for select
  to authenticated
  using (private.period_in_current_household(period_id));

create policy period_symptoms_insert_household
  on public.period_symptoms
  for insert
  to authenticated
  with check (private.period_in_current_household(period_id));

create policy period_symptoms_delete_household
  on public.period_symptoms
  for delete
  to authenticated
  using (private.period_in_current_household(period_id));

-- Direct writes obey the same date boundaries as the form. Locking the parent
-- keeps the range stable while a child row is being written.
create function private.check_period_day_date()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_start_date date;
  v_end_date date;
begin
  select p.start_date, p.end_date into v_start_date, v_end_date
  from public.periods p
  where p.id = new.period_id
  for share;

  if not found then
    raise exception 'period_not_found' using errcode = '42501';
  end if;
  if new.date < v_start_date or new.date > v_end_date then
    raise exception 'flow_date_out_of_range' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger period_days_check_date
  before insert or update on public.period_days
  for each row execute function private.check_period_day_date();

-- Date-only edits from existing clients must also remove out-of-range flow.
create function private.trim_period_days()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.period_days
  where period_id = new.id
    and (date < new.start_date or date > new.end_date);
  return new;
end;
$$;

create trigger periods_trim_days
  after update of start_date, end_date on public.periods
  for each row
  when (old.start_date is distinct from new.start_date or old.end_date is distinct from new.end_date)
  execute function private.trim_period_days();

-- Atomic create/update RPC (security invoker so RLS applies natively to every
-- table write, while audit and prediction triggers still fire on public.periods).
-- Null detail parameters leave existing values alone. An empty string or array
-- clears the corresponding detail.

create or replace function public.save_period(
  p_period_id uuid,
  p_member_id uuid,
  p_start_date date,
  p_end_date date,
  p_note text default null,
  p_flows jsonb default null,
  p_symptoms text[] default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_period public.periods;
  v_note text;
  v_flows jsonb;
  v_symptoms jsonb;
begin
  v_note := nullif(trim(coalesce(p_note, '')), '');

  if p_flows is not null and jsonb_typeof(p_flows) <> 'array' then
    raise exception 'invalid_flows_payload' using errcode = '22023';
  end if;

  if p_period_id is null then
    insert into public.periods (member_id, start_date, end_date, note)
    values (p_member_id, p_start_date, p_end_date, v_note)
    returning * into v_period;
  else
    update public.periods
    set member_id = p_member_id,
        start_date = p_start_date,
        end_date = p_end_date,
        note = case when p_note is null then note else v_note end
    where id = p_period_id
    returning * into v_period;

    if not found then
      raise exception 'period_not_found' using errcode = '42501';
    end if;

    if p_flows is not null then
      delete from public.period_days where period_id = v_period.id;
    end if;
    if p_symptoms is not null then
      delete from public.period_symptoms where period_id = v_period.id;
    end if;
  end if;

  if p_flows is not null and jsonb_array_length(p_flows) > 0 then
    insert into public.period_days (period_id, date, flow)
    select v_period.id, f.date, f.flow
    from jsonb_to_recordset(p_flows) as f(date date, flow text)
    where f.flow is not null;
  end if;

  if p_symptoms is not null and coalesce(array_length(p_symptoms, 1), 0) > 0 then
    insert into public.period_symptoms (period_id, tag)
    select distinct v_period.id, s.tag
    from unnest(p_symptoms) as s(tag);
  end if;

  select coalesce(
    jsonb_agg(jsonb_build_object('date', d.date, 'flow', d.flow) order by d.date asc),
    '[]'::jsonb
  )
  into v_flows
  from public.period_days d
  where d.period_id = v_period.id;

  select coalesce(
    jsonb_agg(jsonb_build_object('tag', s.tag) order by s.tag asc),
    '[]'::jsonb
  )
  into v_symptoms
  from public.period_symptoms s
  where s.period_id = v_period.id;

  return to_jsonb(v_period) || jsonb_build_object(
    'period_days', v_flows,
    'period_symptoms', v_symptoms
  );
end;
$$;

revoke all on function public.save_period(uuid, uuid, date, date, text, jsonb, text[])
  from public, anon, authenticated;
grant execute on function public.save_period(uuid, uuid, date, date, text, jsonb, text[])
  to authenticated;
