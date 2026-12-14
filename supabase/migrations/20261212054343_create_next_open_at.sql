-- DATA-09: when does the store next open?
-- One concern: the public.next_open_at(timestamptz) function.
--
-- Returns p_at when the store is open at p_at, otherwise the earliest later instant at which
-- public.is_store_open is true, looking ahead 90 local days. Returns NULL when p_at is NULL,
-- no store is set (store_settings.location_id), or the store does not open within 90 days.
-- So is_store_open(next_open_at(t)) is always true when the result is not NULL.
--
-- How: the store can only become open at the start of a range or at the end of a time-range
-- closure. The function lists those instants, sorts them, and returns the first one at which
-- is_store_open is true. Two extra candidates per range start cover daylight saving time:
--   - start - 1 hour: Postgres resolves a repeated autumn local time to the later instant, so
--     this catches the first occurrence;
--   - the start truncated to the local hour: Postgres moves a skipped spring local time one
--     hour later, so this catches the moment the clocks change.
-- Closure ends get the same truncated candidate. Extra candidates are safe: a candidate is
-- returned only if the store really is open then, and the earliest real opening is always in
-- the list.
--
-- Cost: at most about three candidates per range start over 92 days plus the closure ends,
-- each checked with is_store_open. It stops at the first open candidate, so it is cheap unless
-- a long closure is in the way (a few hundred is_store_open calls in the worst case with two
-- ranges a day and a 90-day closure). Fine for one store.
--
-- SECURITY INVOKER, like is_store_open.
--
-- Forward-only: no existing migration is edited.

create or replace function public.next_open_at(p_at timestamp with time zone default now())
returns timestamp with time zone
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_location_id uuid;
  v_timezone text;
  v_hours jsonb;
  v_local_date date;
  v_candidate timestamp with time zone;
begin
  if p_at is null then
    return null;
  end if;

  select l.id, l.timezone, l.hours
    into v_location_id, v_timezone, v_hours
  from public.store_settings s
  join public.locations l on l.id = s.location_id;

  if v_location_id is null then
    return null;
  end if;

  if public.is_store_open(p_at) then
    return p_at;
  end if;

  v_local_date := (p_at at time zone v_timezone)::date;

  for v_candidate in
    with range_starts as (
      select d::date + (r.value ->> 'open')::time as local_start
      from generate_series((v_local_date - 1)::timestamp, (v_local_date + 90)::timestamp, interval '1 day') as d
      cross join lateral jsonb_array_elements(
        coalesce(
          v_hours -> (array['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])[extract(isodow from d)::int],
          '[]'::jsonb
        )
      ) as r
    ),
    candidates as (
      select rs.local_start at time zone v_timezone as at from range_starts rs
      union
      select (rs.local_start at time zone v_timezone) - interval '1 hour' from range_starts rs
      union
      select date_trunc('hour', (rs.local_start at time zone v_timezone) at time zone v_timezone) at time zone v_timezone
      from range_starts rs
      union
      select (c.closure_date + c.ends_at) at time zone v_timezone
      from public.store_closures c
      where c.location_id = v_location_id
        and not c.all_day
        and c.closure_date between v_local_date - 1 and v_local_date + 90
      union
      select date_trunc('hour', ((c.closure_date + c.ends_at) at time zone v_timezone) at time zone v_timezone)
        at time zone v_timezone
      from public.store_closures c
      where c.location_id = v_location_id
        and not c.all_day
        and c.closure_date between v_local_date - 1 and v_local_date + 90
    )
    select c.at from candidates c where c.at > p_at order by c.at
  loop
    if public.is_store_open(v_candidate) then
      return v_candidate;
    end if;
  end loop;

  return null;
end
$$;

comment on function public.next_open_at(timestamp with time zone) is
  'DATA-09: p_at if the store is open then, else the next instant it opens (90-day look-ahead), else NULL.';

revoke execute on function public.next_open_at(timestamp with time zone) from public;
grant execute on function public.next_open_at(timestamp with time zone) to anon, authenticated, service_role;
