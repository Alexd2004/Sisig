-- DATA-09: shape check for weekly opening hours.
-- One concern: the private.is_valid_weekly_hours(jsonb) function.
--
-- public.locations.hours (DATA-18) already holds the weekly hours and already allows several
-- ranges per weekday. Nothing checks its shape, so a malformed value would make
-- public.is_store_open fail with a cast error. This function returns true for a valid value
-- and false otherwise. It never raises. The next migration uses it in a CHECK on
-- locations.hours.
--
-- Valid shape: a JSON object whose keys are weekday names (mon, tue, wed, thu, fri, sat, sun),
-- each mapped to an array of {"open": "HH:MM", "close": "HH:MM"} objects (exactly those two
-- keys, 00:00-23:59, open <> close). A missing day means closed all day; {} means always
-- closed. A range whose close is earlier than its open runs overnight and ends the next day
-- at close ("close": "00:00" means until midnight). Overlapping ranges are allowed and simply
-- combine.
--
-- EXECUTE is revoked from every API role (anon, authenticated and service_role): only the
-- CHECK on locations (a table no API role writes) calls it. If a later ticket lets any API
-- role, service_role included, write locations.hours directly, it must grant EXECUTE to that
-- role or write through a SECURITY DEFINER RPC, because Postgres checks EXECUTE on functions
-- used in a CHECK for the writing role.
--
-- Forward-only: no existing migration is edited.

create or replace function private.is_valid_weekly_hours(p_hours jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_day text;
  v_ranges jsonb;
  v_range jsonb;
begin
  if p_hours is null or jsonb_typeof(p_hours) <> 'object' then
    return false;
  end if;

  for v_day, v_ranges in select e.key, e.value from jsonb_each(p_hours) e loop
    if v_day not in ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun') then
      return false;
    end if;
    if jsonb_typeof(v_ranges) <> 'array' then
      return false;
    end if;

    for v_range in select r.value from jsonb_array_elements(v_ranges) r loop
      if jsonb_typeof(v_range) <> 'object' then
        return false;
      end if;
      if (select count(*) from jsonb_object_keys(v_range)) <> 2 then
        return false;
      end if;
      if jsonb_typeof(v_range -> 'open') is distinct from 'string'
         or jsonb_typeof(v_range -> 'close') is distinct from 'string' then
        return false;
      end if;
      if (v_range ->> 'open') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         or (v_range ->> 'close') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
        return false;
      end if;
      if (v_range ->> 'open') = (v_range ->> 'close') then
        return false;
      end if;
    end loop;
  end loop;

  return true;
end
$$;

comment on function private.is_valid_weekly_hours(jsonb) is
  'DATA-09: true when the value is a valid weekly hours object ({"mon":[{"open":"HH:MM","close":"HH:MM"}],...}). Never raises.';

revoke execute on function private.is_valid_weekly_hours(jsonb) from public, anon, authenticated, service_role;
