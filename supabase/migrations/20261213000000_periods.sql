-- Issue #3: periods table, automatic audit fields (logged_by / updated_by),
-- and household-scoped row-level security.
--
-- Rules from docs/lunari-design.md (Q1, Q6, Q13):
--   * Any member of a household can log, view, edit, and end periods for any
--     member of that same household.
--   * Nobody outside the household can read or write any period.
--   * Every period records logged_by_member_id (creator, immutable) and
--     updated_by_member_id (last editor), enforced server-side by trigger.

create table public.periods (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  start_date date not null,
  end_date date null,
  note text null check (note is null or char_length(note) <= 1000),
  logged_by_member_id uuid null references public.members(id) on delete set null,
  updated_by_member_id uuid null references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint periods_end_after_start check (end_date is null or end_date >= start_date)
);

create index periods_member_start_idx on public.periods (member_id, start_date desc);
create index periods_start_date_idx on public.periods (start_date desc, created_at desc);

-- Private RLS and audit helpers (not exposed through the Data API).

create or replace function private.current_member_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id
  from public.members m
  where m.auth_user_id = auth.uid()
  limit 1;
$$;

create or replace function private.member_in_current_household(p_member_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.members m
    where m.id = p_member_id
      and m.household_id = private.current_household_id()
  );
$$;

create or replace function private.periods_set_audit_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_member_id uuid := private.current_member_id();
begin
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

create trigger periods_set_audit_fields_trigger
  before insert or update on public.periods
  for each row
  execute function private.periods_set_audit_fields();

-- Row-level security & least-privilege grants.

alter table public.periods enable row level security;

revoke all on public.periods from public, anon, authenticated;

grant select, delete on public.periods to authenticated;
grant insert (member_id, start_date, end_date, note) on public.periods to authenticated;
grant update (member_id, start_date, end_date, note) on public.periods to authenticated;

create policy periods_select_household
  on public.periods
  for select
  to authenticated
  using (private.member_in_current_household(member_id));

create policy periods_insert_household
  on public.periods
  for insert
  to authenticated
  with check (private.member_in_current_household(member_id));

create policy periods_update_household
  on public.periods
  for update
  to authenticated
  using (private.member_in_current_household(member_id))
  with check (private.member_in_current_household(member_id));

create policy periods_delete_household
  on public.periods
  for delete
  to authenticated
  using (private.member_in_current_household(member_id));
