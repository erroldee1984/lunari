-- Issue #7: public holidays (imported yearly from Nager.Date), household custom
-- days off, and the schedules that keep holidays and predictions fresh.
--
-- Rules from docs/lunari-design.md (Q9, Q10):
--   * Public holidays for the household's country (default PH) come from
--     https://date.nager.at/api/v3/PublicHolidays/{year}/{country}, imported for the
--     current and next year, yearly by pg_cron and on demand from Settings.
--   * Re-importing a year is idempotent: rows are upserted, and rows Nager.Date no
--     longer lists for that country and year are removed. A failed fetch changes nothing.
--   * Custom days off belong to one household; any member can add (date + label) or
--     remove them, and each records who added it.

create extension if not exists http with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- Only SECURITY DEFINER import functions below may make outbound requests:
-- revoke the http extension's functions from client roles (no SSRF via the Data API).
do $$
declare
  v_fn regprocedure;
begin
  for v_fn in
    select p.oid::regprocedure
    from pg_proc p
    join pg_depend d on d.objid = p.oid and d.deptype = 'e'
    join pg_extension e on e.oid = d.refobjid and e.extname = 'http'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', v_fn);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Holidays: shared reference data, readable by every signed-in member.

create table public.holidays (
  country text not null check (country ~ '^[A-Z]{2}$'),
  date date not null,
  name text not null check (char_length(name) between 1 and 200),
  source text not null default 'nager.date',
  imported_at timestamptz not null default now(),
  primary key (country, date, name)
);

create index holidays_country_date_idx on public.holidays (country, date);

alter table public.holidays enable row level security;

revoke all on public.holidays from public, anon, authenticated;
grant select on public.holidays to authenticated;

create policy holidays_select_authenticated
  on public.holidays
  for select
  to authenticated
  using (true);

-- Upserts one year of Nager.Date holidays from an already-fetched JSON array.
-- Kept separate from the HTTP call so it can be tested without the network.
create or replace function private.import_holidays_payload(
  p_country text,
  p_year integer,
  p_payload jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_count integer;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'array' or jsonb_array_length(p_payload) = 0 then
    raise exception 'holiday_import_empty: no holidays returned for % %', p_country, p_year
      using errcode = '22023';
  end if;

  -- Distinct (date, name) pairs for the requested year.
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  into v_rows
  from (
    select distinct (item->>'date')::date as date, left(btrim(item->>'name'), 200) as name
    from jsonb_array_elements(p_payload) as item
    where item->>'date' is not null
      and nullif(btrim(item->>'name'), '') is not null
      and extract(year from (item->>'date')::date) = p_year
  ) t;

  v_count := jsonb_array_length(v_rows);
  if v_count = 0 then
    raise exception 'holiday_import_empty: no holidays for % in year %', p_country, p_year
      using errcode = '22023';
  end if;

  delete from public.holidays h
  where h.country = p_country
    and h.source = 'nager.date'
    and h.date >= make_date(p_year, 1, 1)
    and h.date < make_date(p_year + 1, 1, 1)
    and not exists (
      select 1
      from jsonb_to_recordset(v_rows) as i(date date, name text)
      where i.date = h.date and i.name = h.name
    );

  insert into public.holidays (country, date, name, source, imported_at)
  select p_country, i.date, i.name, 'nager.date', now()
  from jsonb_to_recordset(v_rows) as i(date date, name text)
  on conflict (country, date, name) do update
    set source = excluded.source,
        imported_at = excluded.imported_at;

  return v_count;
end;
$$;

-- Fetches one year of public holidays from Nager.Date and imports them.
create or replace function private.import_holidays(p_country text, p_year integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_response extensions.http_response;
begin
  if p_country !~ '^[A-Z]{2}$' or p_year < 2000 or p_year > 2100 then
    raise exception 'holiday_import_invalid: % %', p_country, p_year using errcode = '22023';
  end if;

  v_response := extensions.http_get(
    format('https://date.nager.at/api/v3/PublicHolidays/%s/%s', p_year, p_country)
  );

  if v_response.status <> 200 then
    raise exception 'holiday_import_failed: Nager.Date returned HTTP % for % %',
      v_response.status, p_country, p_year
      using errcode = '58000';
  end if;

  return private.import_holidays_payload(p_country, p_year, v_response.content::jsonb);
end;
$$;

-- Imports the current and next year (Asia/Manila calendar) for one country.
create or replace function private.import_holidays_for_country(p_country text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year integer := extract(year from (now() at time zone 'Asia/Manila'))::integer;
  v_offset integer;
  v_total integer := 0;
  v_ok boolean := false;
  v_error text;
begin
  for v_offset in 0..1 loop
    begin
      v_total := v_total + private.import_holidays(p_country, v_year + v_offset);
      v_ok := true;
    exception when others then
      v_error := sqlerrm;
      raise warning 'holiday import failed for % %: %', p_country, v_year + v_offset, v_error;
    end;
  end loop;

  if not v_ok then
    raise exception 'holiday_import_failed: %', v_error using errcode = 'P0001';
  end if;

  return v_total;
end;
$$;

-- Yearly job: every country any household uses (PH by default).
create or replace function private.import_holidays_all()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_country text;
begin
  for v_country in
    select distinct upper(btrim(h.holiday_country)) from public.households h
    where upper(btrim(h.holiday_country)) ~ '^[A-Z]{2}$'
    union
    select 'PH'
  loop
    begin
      perform private.import_holidays_for_country(v_country);
    exception when others then
      -- One country's failed fetch must not undo the others. Next year was already
      -- imported a year ago, and anyone can retry from Settings › Days off.
      raise warning 'holiday import failed for %: %', v_country, sqlerrm;
    end;
  end loop;
end;
$$;

-- Manual refresh from Settings › Days off: re-imports the caller's household country.
create or replace function public.refresh_holidays()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_country text;
  v_year integer := extract(year from (now() at time zone 'Asia/Manila'))::integer;
  v_count integer;
begin
  select upper(btrim(h.holiday_country)) into v_country
  from public.households h
  where h.id = private.current_household_id();

  if v_country is null then
    raise exception 'not_in_household' using errcode = '42501';
  end if;

  -- Cooldown: a refresh within the last 10 minutes reuses that import instead of
  -- calling Nager.Date again, so repeated taps cannot hammer the API or the database.
  if exists (
    select 1 from public.holidays h
    where h.country = v_country
      and h.source = 'nager.date'
      and h.imported_at > now() - interval '10 minutes'
  ) then
    select count(*) into v_count
    from public.holidays h
    where h.country = v_country
      and h.date >= make_date(v_year, 1, 1)
      and h.date < make_date(v_year + 2, 1, 1);
    return jsonb_build_object(
      'country', v_country, 'from_year', v_year, 'to_year', v_year + 1, 'imported', v_count, 'cached', true
    );
  end if;

  v_count := private.import_holidays_for_country(v_country);

  return jsonb_build_object(
    'country', v_country,
    'from_year', v_year,
    'to_year', v_year + 1,
    'imported', v_count,
    'cached', false
  );
end;
$$;

revoke all on function private.import_holidays_payload(text, integer, jsonb) from public, anon, authenticated;
revoke all on function private.import_holidays(text, integer) from public, anon, authenticated;
revoke all on function private.import_holidays_for_country(text) from public, anon, authenticated;
revoke all on function private.import_holidays_all() from public, anon, authenticated;
revoke all on function public.refresh_holidays() from public, anon;
grant execute on function public.refresh_holidays() to authenticated;

-- ---------------------------------------------------------------------------
-- Custom days off: household-scoped, any member can add or remove.

create table public.custom_days_off (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  date date not null,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  added_by_member_id uuid null references public.members(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint custom_days_off_one_per_day unique (household_id, date)
);

create index custom_days_off_household_date_idx on public.custom_days_off (household_id, date);

create or replace function private.custom_days_off_set_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_id uuid := private.current_member_id();
  v_household_id uuid := private.current_household_id();
begin
  if v_member_id is null or v_household_id is null then
    raise exception 'not_in_household' using errcode = '42501';
  end if;

  new.household_id := v_household_id;
  new.added_by_member_id := v_member_id;
  new.label := btrim(new.label);
  new.created_at := now();
  return new;
end;
$$;

create trigger custom_days_off_set_fields_trigger
  before insert on public.custom_days_off
  for each row
  execute function private.custom_days_off_set_fields();

alter table public.custom_days_off enable row level security;

revoke all on public.custom_days_off from public, anon, authenticated;
grant select, delete on public.custom_days_off to authenticated;
grant insert (date, label) on public.custom_days_off to authenticated;

create policy custom_days_off_select_household
  on public.custom_days_off
  for select
  to authenticated
  using (household_id = private.current_household_id());

create policy custom_days_off_insert_household
  on public.custom_days_off
  for insert
  to authenticated
  with check (household_id = private.current_household_id());

create policy custom_days_off_delete_household
  on public.custom_days_off
  for delete
  to authenticated
  using (household_id = private.current_household_id());

-- ---------------------------------------------------------------------------
-- Schedules (pg_cron). cron.schedule replaces a job with the same name.
--   * Holidays: yearly on Jan 1, 00:05 Asia/Manila (Dec 31, 16:05 UTC).
--   * Predictions: nightly at 00:00 Asia/Manila (16:00 UTC). Issue #4's migration
--     only scheduled this when pg_cron was already installed, which it was not in
--     production, so it is (re)scheduled here now that this migration installs pg_cron.

select cron.schedule('lunari-yearly-holidays', '5 16 31 12 *', 'select private.import_holidays_all();');
select cron.schedule('lunari-nightly-predictor-v1', '0 16 * * *', 'select private.recompute_all_predictions();');

-- First import when this migration is applied, so holidays show straight away rather
-- than after the Jan 1 job. Best effort: without network access (some CI or local
-- databases) it is skipped, and Settings › Days off › Refresh imports later.
do $$
begin
  perform private.import_holidays_all();
exception when others then
  raise notice 'initial holiday import skipped: %', sqlerrm;
end;
$$;
