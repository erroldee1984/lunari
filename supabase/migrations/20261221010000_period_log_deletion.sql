-- Existing period-wide symptom tags have no date. Dated tags use a separate
-- relation so older clients can still read and write their existing tags.
create table public.period_day_symptoms (
  period_id uuid not null references public.periods(id) on delete cascade,
  date date not null,
  tag text not null check (
    tag in ('Cramps', 'Headache', 'Bloating', 'Tired', 'Mood swings', 'Back pain', 'Acne')
  ),
  primary key (period_id, date, tag)
);

alter table public.period_day_symptoms enable row level security;
revoke all on public.period_day_symptoms from public, anon, authenticated;
grant select, insert, delete on public.period_day_symptoms to authenticated;
grant select on public.period_day_symptoms to service_role;

create policy period_day_symptoms_select_household on public.period_day_symptoms
  for select to authenticated using (private.period_in_current_household(period_id));
create policy period_day_symptoms_insert_household on public.period_day_symptoms
  for insert to authenticated with check (private.period_in_current_household(period_id));
create policy period_day_symptoms_delete_household on public.period_day_symptoms
  for delete to authenticated using (private.period_in_current_household(period_id));

create trigger period_day_symptoms_check_date
  before insert on public.period_day_symptoms
  for each row execute function private.check_period_day_date();

create function private.trim_period_day_symptoms()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.period_day_symptoms
  where period_id = new.id
    and (date < new.start_date or date > new.end_date);
  return new;
end;
$$;

create trigger periods_trim_day_symptoms
  after update of start_date, end_date on public.periods
  for each row
  when (old.start_date is distinct from new.start_date or old.end_date is distinct from new.end_date)
  execute function private.trim_period_day_symptoms();

-- Write one date's symptoms, or clear both that day's flow and symptoms.
-- Updating the parent locks it against edits and runs audit and prediction triggers.
create function public.update_period_day(
  p_period_id uuid,
  p_date date,
  p_symptoms text[],
  p_clear_flow boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_period public.periods;
begin
  update public.periods
  set note = note
  where id = p_period_id and p_date >= start_date and (end_date is null or p_date <= end_date)
  returning * into v_period;

  if not found then
    raise exception 'period_day_not_found' using errcode = '42501';
  end if;

  delete from public.period_day_symptoms where period_id = p_period_id and date = p_date;
  if p_clear_flow then
    delete from public.period_days where period_id = p_period_id and date = p_date;
  else
    insert into public.period_day_symptoms (period_id, date, tag)
    select distinct p_period_id, p_date, s.tag
    from unnest(p_symptoms) as s(tag);
  end if;

  return jsonb_build_object(
    'updated_at', v_period.updated_at,
    'updated_by_member_id', v_period.updated_by_member_id
  );
end;
$$;

revoke all on function public.update_period_day(uuid, date, text[], boolean) from public, anon, authenticated;
grant execute on function public.update_period_day(uuid, date, text[], boolean) to authenticated;

-- Keep the legacy save RPC's signature and response available to installed apps.
create function public.save_period_with_day_symptoms(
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
  v_saved jsonb;
begin
  v_saved := public.save_period(p_period_id, p_member_id, p_start_date, p_end_date, p_note, p_flows, p_symptoms);
  return v_saved || jsonb_build_object('period_day_symptoms', coalesce((
    select jsonb_agg(jsonb_build_object('date', s.date, 'tag', s.tag) order by s.date, s.tag)
    from public.period_day_symptoms s where s.period_id = (v_saved->>'id')::uuid
  ), '[]'::jsonb));
end;
$$;

revoke all on function public.save_period_with_day_symptoms(uuid, uuid, date, date, text, jsonb, text[])
  from public, anon, authenticated;
grant execute on function public.save_period_with_day_symptoms(uuid, uuid, date, date, text, jsonb, text[])
  to authenticated;

-- Include dated tags in personal exports alongside the existing period details.
create or replace function public.export_my_period_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member_id uuid := private.current_member_id();
begin
  if v_member_id is null then
    raise exception 'not_in_household' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'start_date', p.start_date,
      'end_date', p.end_date,
      'note', p.note,
      'period_days', coalesce((
        select jsonb_agg(jsonb_build_object('date', d.date, 'flow', d.flow) order by d.date)
        from public.period_days d where d.period_id = p.id
      ), '[]'::jsonb),
      'period_symptoms', coalesce((
        select jsonb_agg(jsonb_build_object('tag', s.tag) order by s.tag)
        from public.period_symptoms s where s.period_id = p.id
      ), '[]'::jsonb),
      'period_day_symptoms', coalesce((
        select jsonb_agg(jsonb_build_object('date', s.date, 'tag', s.tag) order by s.date, s.tag)
        from public.period_day_symptoms s where s.period_id = p.id
      ), '[]'::jsonb)
    ) order by p.start_date desc, p.created_at desc, p.id)
    from public.periods p where p.member_id = v_member_id
  ), '[]'::jsonb);
end;
$$;
