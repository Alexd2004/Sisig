-- DATA-09: is the store open at a given time?
-- One concern: the public.is_store_open(timestamptz) function.
--
-- Used by ORD-02 (order placement) and the apps. The store is the location that
-- public.store_settings.location_id points at; when it is not set, the store is closed.
--
-- Semantics, all in the location's local time (locations.timezone):
--   - Each range in locations.hours belongs to a business date D (its weekday key) and covers
--     [D + open, D + close), plus one day when close < open (an overnight range). The open
--     time counts as open, the close time as closed.
--   - The store is open when a range of D = the local date or of D - 1 (the overnight spill)
--     covers the local time, that range's business date has no all-day closure, and no
--     time-range closure on the local date covers the local time.
-- Daylight saving time needs no special code: the instant is converted to local wall-clock
-- time first, so the skipped spring hour never occurs and the repeated autumn hour counts as
-- open both times when it is inside a range.
--
-- Opening hours and closures only: the function does not read the ordering_enabled kill
-- switches (app_config, locations). ORD-02 combines them and raises STORE_CLOSED (SS011,
-- already in the DATA-13 catalogue). A NULL time returns false.
--
-- SECURITY INVOKER: it reads only data that anon may read (store_settings.location_id,
-- locations, store_closures).
--
-- Forward-only: no existing migration is edited.

create or replace function public.is_store_open(p_at timestamp with time zone default now())
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  with store as (
    select l.id as location_id, l.hours, (p_at at time zone l.timezone) as local_ts
    from public.store_settings s
    join public.locations l on l.id = s.location_id
  ),
  ranges as (
    select
      st.location_id,
      st.local_ts,
      b.business_date,
      b.business_date + (r.value ->> 'open')::time as range_start,
      b.business_date + (r.value ->> 'close')::time
        + case when (r.value ->> 'close')::time < (r.value ->> 'open')::time
            then interval '1 day' else interval '0' end as range_end
    from store st
    cross join lateral (values (st.local_ts::date), (st.local_ts::date - 1)) as b (business_date)
    cross join lateral jsonb_array_elements(
      coalesce(
        st.hours -> (array['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])[extract(isodow from b.business_date)::int],
        '[]'::jsonb
      )
    ) as r
  )
  select coalesce(
    exists (
      select 1
      from ranges rg
      where rg.local_ts >= rg.range_start
        and rg.local_ts < rg.range_end
        and not exists (
          select 1
          from public.store_closures c
          where c.location_id = rg.location_id
            and c.closure_date = rg.business_date
            and c.all_day
        )
    )
    and not exists (
      select 1
      from store st
      join public.store_closures c
        on c.location_id = st.location_id
       and c.closure_date = st.local_ts::date
       and not c.all_day
      where st.local_ts::time >= c.starts_at
        and st.local_ts::time < c.ends_at
    ),
    false
  );
$$;

comment on function public.is_store_open(timestamp with time zone) is
  'DATA-09: true when the ordering store is open at p_at (weekly hours in its time zone, overnight ranges, closures). Ignores ordering_enabled.';

revoke execute on function public.is_store_open(timestamp with time zone) from public;
grant execute on function public.is_store_open(timestamp with time zone) to anon, authenticated, service_role;
