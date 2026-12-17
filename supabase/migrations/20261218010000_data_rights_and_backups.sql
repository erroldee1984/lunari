-- Data rights are scoped to the signed-in member, even though the household
-- can edit and read one another's periods through the regular app policies.
create function public.export_my_period_data()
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
      ), '[]'::jsonb)
    ) order by p.start_date desc, p.created_at desc, p.id)
    from public.periods p where p.member_id = v_member_id
  ), '[]'::jsonb);
end;
$$;

create function public.delete_my_period_data()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_id uuid := private.current_member_id();
begin
  if v_member_id is null then
    raise exception 'not_in_household' using errcode = '42501';
  end if;

  -- The period foreign keys cascade to flow and symptoms. Clear predictions
  -- from every predictor version, including those without a linked period.
  delete from public.periods where member_id = v_member_id;
  delete from public.predictions where member_id = v_member_id;
end;
$$;

create table private.backup_status (
  singleton boolean primary key default true check (singleton),
  last_attempt_at timestamptz not null,
  last_attempt_succeeded boolean not null,
  last_success_at timestamptz
);

alter table private.backup_status enable row level security;
revoke all on private.backup_status from public, anon, authenticated;

-- Only the backup workflow's database role may report results. The public API
-- exposes timestamps and the outcome, with no storage or credential metadata.
create function private.record_backup_result(p_succeeded boolean)
returns void
language sql
set search_path = ''
as $$
  insert into private.backup_status (last_attempt_at, last_attempt_succeeded, last_success_at)
  values (statement_timestamp(), p_succeeded, case when p_succeeded then statement_timestamp() end)
  on conflict (singleton) do update
  set last_attempt_at = excluded.last_attempt_at,
      last_attempt_succeeded = excluded.last_attempt_succeeded,
      last_success_at = coalesce(excluded.last_success_at, backup_status.last_success_at);
$$;

create function public.get_backup_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.current_member_id() is null then
    raise exception 'not_in_household' using errcode = '42501';
  end if;

  return (
    select jsonb_build_object(
      'last_attempt_at', b.last_attempt_at,
      'last_attempt_succeeded', b.last_attempt_succeeded,
      'last_success_at', b.last_success_at,
      'overdue', coalesce(b.last_success_at < statement_timestamp() - interval '8 days', false)
    ) from private.backup_status b
  );
end;
$$;

revoke all on function private.record_backup_result(boolean) from public, anon, authenticated, service_role;
revoke all on function public.export_my_period_data(), public.delete_my_period_data(), public.get_backup_status()
  from public, anon, authenticated;
grant execute on function public.export_my_period_data(), public.delete_my_period_data(), public.get_backup_status()
  to authenticated;
