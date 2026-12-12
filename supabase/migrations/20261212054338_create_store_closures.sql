-- DATA-09: store closures (holidays, private events).
-- One concern: the public.store_closures table, its policies and grants.
--
-- A closure belongs to one location and one local date (the store's time zone). It is either
-- all day or a time range [starts_at, ends_at) on that date. Time-range closures do not run
-- past midnight: a closure over midnight is two rows. public.is_store_open applies them:
--   - an all-day closure on date D cancels every opening range that starts on D, including
--     the part of an overnight range that runs past midnight into D + 1;
--   - a time-range closure blocks that clock window on D, whatever range it falls in.
-- reason is shown to customers, so it must not hold personal details.
--
-- Everyone may read closures (the app shows them). Admins (public.is_admin(), read from the
-- JWT) write them directly through the API, as with app_config.
--
-- Forward-only: no existing migration is edited.

create table public.store_closures (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id) on delete cascade,
  closure_date date not null,
  reason text,
  all_day boolean not null default true,
  starts_at time,
  ends_at time,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint store_closures_all_day_matches_times
    check (
      (all_day and starts_at is null and ends_at is null)
      or (not all_day and starts_at is not null and ends_at is not null)
    ),
  constraint store_closures_time_range_order
    check (starts_at is null or ends_at is null or starts_at < ends_at),
  constraint store_closures_reason_length
    check (reason is null or char_length(reason) between 1 and 200)
);

comment on table public.store_closures is
  'Store closures (DATA-09): all day or a time range on one local date. Read by public.is_store_open and public.next_open_at.';
comment on column public.store_closures.closure_date is
  'Local date in the location''s time zone.';
comment on column public.store_closures.reason is
  'Shown to customers (for example "Christmas Day"). No personal details.';
comment on column public.store_closures.ends_at is
  'Exclusive end of a time-range closure; ''24:00'' closes until midnight.';
comment on column public.store_closures.updated_at is
  'Not maintained by a trigger: set it to now() in the same UPDATE.';

create index idx_store_closures_location_id_closure_date
  on public.store_closures (location_id, closure_date);

-- RLS: everyone may read; only admins may write.
alter table public.store_closures enable row level security;

create policy "Anyone can view store closures"
  on public.store_closures
  for select
  to anon, authenticated
  using (true);

create policy "Admins can insert store closures"
  on public.store_closures
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy "Admins can update store closures"
  on public.store_closures
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins can delete store closures"
  on public.store_closures
  for delete
  to authenticated
  using ((select public.is_admin()));

revoke all on public.store_closures from anon, authenticated, service_role;
grant select on public.store_closures to anon, authenticated, service_role;
grant insert, update, delete on public.store_closures to authenticated;
