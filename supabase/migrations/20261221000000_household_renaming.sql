-- Keep the household RLS policies and the existing shared member fields.
create function private.apply_rename_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Match JavaScript trim() independently of the database locale.
  whitespace constant text := U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';
begin
  if tg_table_name = 'households' then
    new.name := btrim(new.name, whitespace);
  else
    if old.auth_user_id is distinct from auth.uid() then
      raise insufficient_privilege using message = 'cannot_rename_other_member';
    end if;
    new.display_name := btrim(new.display_name, whitespace);
  end if;
  return new;
end;
$$;

create trigger validate_household_rename
before update of name on public.households
for each row
when (old.name is distinct from new.name)
execute function private.apply_rename_update();

create trigger validate_member_rename
before update of display_name on public.members
for each row
when (old.display_name is distinct from new.display_name)
execute function private.apply_rename_update();
