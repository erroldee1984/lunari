-- Issue #4: predictions table, server-side Fixed cycle v1 recomputation triggers,
-- nightly schedule, and household-scoped read-only RLS.
--
-- Rules from docs/lunari-design.md (Q6, Q7, Q8):
--   * Everything in the app reads predictions ONLY from public.predictions.
--   * Every prediction stores predictor ('fixed-cycle') and predictor_version ('v1')
--     so a future AI Predictor can run in shadow mode or replace v1 cleanly.
--   * Recomputed automatically on period insert/update/delete, member cycle settings
--     changes, and nightly for every member.

create table public.predictions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  cycle_index integer not null check (cycle_index between 1 and 4),
  predicted_start date not null,
  predicted_end date not null,
  buffer_before_days integer not null default 1 check (buffer_before_days >= 0),
  buffer_after_days integer not null default 1 check (buffer_after_days >= 0),
  days_late integer not null default 0 check (days_late >= 0),
  confidence numeric null,
  predictor text not null,
  predictor_version text not null,
  based_on_period_id uuid null references public.periods(id) on delete set null,
  computed_at timestamptz not null default now(),
  is_active boolean not null default true,
  constraint predictions_end_after_start check (predicted_end >= predicted_start),
  unique (member_id, predictor, predictor_version, cycle_index)
);

create index predictions_member_active_idx
  on public.predictions (member_id, is_active, cycle_index);

-- Server-side Fixed cycle v1 recomputation helper in private schema.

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
  where m.id = p_member_id;

  if not found then
    return;
  end if;

  select * into v_latest
  from public.periods p
  where p.member_id = p_member_id
  order by p.start_date desc, p.created_at desc, p.id asc
  limit 1;

  -- Remove existing fixed-cycle v1 predictions for this member before writing fresh ones.
  delete from public.predictions
  where member_id = p_member_id
    and predictor = 'fixed-cycle'
    and predictor_version = 'v1';

  if not found and v_latest.id is null then
    return;
  end if;

  if v_latest.id is null then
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
    );
  end loop;
end;
$$;

create or replace function private.recompute_all_predictions()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_id uuid;
begin
  for v_member_id in select m.id from public.members m loop
    perform private.recompute_predictions_for_member(v_member_id);
  end loop;
end;
$$;

-- Trigger functions for periods and member cycle settings.

create or replace function private.trg_periods_recompute_predictions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.recompute_predictions_for_member(old.member_id);
    return old;
  end if;

  if tg_op = 'UPDATE' and old.member_id <> new.member_id then
    perform private.recompute_predictions_for_member(old.member_id);
  end if;

  perform private.recompute_predictions_for_member(new.member_id);
  return new;
end;
$$;

create trigger periods_recompute_predictions_trigger
  after insert or update or delete on public.periods
  for each row
  execute function private.trg_periods_recompute_predictions();

create or replace function private.trg_members_recompute_predictions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.recompute_predictions_for_member(new.id);
  return new;
end;
$$;

create trigger members_recompute_predictions_trigger
  after update of cycle_length, period_length_override, timezone on public.members
  for each row
  execute function private.trg_members_recompute_predictions();

-- Nightly recomputation schedule (00:00 Asia/Manila = 16:00 UTC) when pg_cron is installed.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'lunari-nightly-predictor-v1',
      '0 16 * * *',
      'select private.recompute_all_predictions();'
    );
  end if;
exception when others then
  -- Ignore if cron schema permissions are unavailable in a local test environment.
  null;
end;
$$;

-- Row-level security & read-only grants for clients.

alter table public.predictions enable row level security;

revoke all on public.predictions from public, anon, authenticated;
grant select on public.predictions to authenticated;

create policy predictions_select_household
  on public.predictions
  for select
  to authenticated
  using (private.member_in_current_household(member_id));

-- Backfill predictions for any periods already logged before this migration.
select private.recompute_all_predictions();
