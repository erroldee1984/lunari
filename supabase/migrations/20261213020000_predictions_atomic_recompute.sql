-- Follow-up to 20261213010000_predictions.sql: make
-- private.recompute_predictions_for_member serialize per member and upsert
-- atomically via ON CONFLICT DO UPDATE (deleting only when no logged periods remain).

create or replace function private.recompute_predictions_for_member(
  p_member_id uuid,
  p_today date default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member public.members;
  v_latest public.periods;
  v_period_len integer;
  v_today date;
  v_next_start date;
  v_days_late integer := 0;
  v_cycle_start date;
  v_cycle_end date;
  v_idx integer;
begin
  select * into v_member
  from public.members m
  where m.id = p_member_id
  for update;

  if not found then
    return;
  end if;

  select * into v_latest
  from public.periods p
  where p.member_id = p_member_id
  order by p.start_date desc, p.created_at desc, p.id asc
  limit 1;

  if v_latest.id is null then
    delete from public.predictions
    where member_id = p_member_id
      and predictor = 'fixed-cycle'
      and predictor_version = 'v1';
    return;
  end if;

  -- Learn usual period length from completed periods (rounded mean, default 5).
  if v_member.period_length_override is not null then
    v_period_len := greatest(1, v_member.period_length_override);
  else
    select coalesce(
      greatest(1, round(avg((p.end_date - p.start_date) + 1))::integer),
      5
    )
    into v_period_len
    from public.periods p
    where p.member_id = p_member_id
      and p.end_date is not null
      and p.end_date >= p.start_date;
  end if;

  v_today := coalesce(
    p_today,
    (now() at time zone coalesce(nullif(trim(v_member.timezone), ''), 'Asia/Manila'))::date
  );

  v_next_start := v_latest.start_date + v_member.cycle_length;

  -- Overdue rule: if predicted start has passed without a new logged start,
  -- hold the estimate at today and record days_late.
  if v_next_start < v_today then
    v_days_late := v_today - v_next_start;
    v_next_start := v_today;
  end if;

  for v_idx in 1..4 loop
    v_cycle_start := v_next_start + ((v_idx - 1) * v_member.cycle_length);
    v_cycle_end := v_cycle_start + (v_period_len - 1);

    insert into public.predictions (
      member_id,
      cycle_index,
      predicted_start,
      predicted_end,
      buffer_before_days,
      buffer_after_days,
      days_late,
      confidence,
      predictor,
      predictor_version,
      based_on_period_id,
      computed_at,
      is_active
    ) values (
      p_member_id,
      v_idx,
      v_cycle_start,
      v_cycle_end,
      1,
      1,
      case when v_idx = 1 then v_days_late else 0 end,
      null,
      'fixed-cycle',
      'v1',
      v_latest.id,
      now(),
      true
    )
    on conflict (member_id, predictor, predictor_version, cycle_index) do update
    set predicted_start = excluded.predicted_start,
        predicted_end = excluded.predicted_end,
        buffer_before_days = excluded.buffer_before_days,
        buffer_after_days = excluded.buffer_after_days,
        days_late = excluded.days_late,
        confidence = excluded.confidence,
        based_on_period_id = excluded.based_on_period_id,
        computed_at = excluded.computed_at,
        is_active = excluded.is_active;
  end loop;
end;
$$;
