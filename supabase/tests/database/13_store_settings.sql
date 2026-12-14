-- pgTAP tests for DATA-09 store settings: the store_settings singleton, store_closures, the
-- store_public view, the locations.hours shape check, is_store_open and next_open_at.
-- Times are written in UTC with the store's local time in the description. Stores A and B
-- are in America/Edmonton, which the bundled time zone data keeps on UTC-6 all year from
-- November 2026 (Alberta's permanent daylight time), so the DST tests use store C in
-- America/Toronto (the ticket's default, pending Q-A2-01). Toronto changes in 2027 on
-- 14 March (07:00Z, 02:00 EST -> 03:00 EDT) and 7 November (06:00Z, 02:00 EDT -> 01:00 EST).
-- Fixtures use the 13000000- prefix. Runs as postgres; everything is rolled back at the end.

begin;
select plan(86);

-- Helpers ------------------------------------------------------------------

create or replace function pg_temp.act_as(p_uid uuid, p_app_role text)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'app_role', p_app_role)::text, true);
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
end $$;

create or replace function pg_temp.act_anon()
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

-- Test 1: the seed links the singleton to the PLACEHOLDER store (before any fixture).
select is(
  (select location_id from public.store_settings),
  '10ca7100-0000-4000-8000-000000000001'::uuid,
  'the seed points store_settings at the PLACEHOLDER store'
);

-- Tests 2-12: structure, RLS, policies and grants.
select columns_are(
  'public', 'store_settings',
  array['id', 'location_id', 'contact_email', 'social_links', 'pickup_slot_minutes',
        'max_orders_per_slot', 'created_at', 'updated_at'],
  'store_settings has the expected columns'
);
select columns_are(
  'public', 'store_closures',
  array['id', 'location_id', 'closure_date', 'reason', 'all_day', 'starts_at', 'ends_at',
        'created_at', 'updated_at'],
  'store_closures has the expected columns'
);
select has_view('public', 'store_public', 'store_public view exists');
select ok(
  (select 'security_invoker=true' = any (reloptions) from pg_class where oid = 'public.store_public'::regclass),
  'store_public runs as the caller (security_invoker)'
);
select ok(
  (select bool_and(relrowsecurity) from pg_class
    where oid in ('public.store_settings'::regclass, 'public.store_closures'::regclass)),
  'RLS is enabled on store_settings and store_closures'
);
select policies_are(
  'public', 'store_settings',
  array['Anyone can view store settings', 'Admins can update store settings'],
  'store_settings has the public read policy and the admin update policy'
);
select policies_are(
  'public', 'store_closures',
  array['Anyone can view store closures', 'Admins can insert store closures',
        'Admins can update store closures', 'Admins can delete store closures'],
  'store_closures has the public read policy and the admin write policies'
);
select table_privs_are('public', 'store_settings', 'anon', array[]::name[],
  'anon has no table-wide privilege on store_settings (column grants only)');
select table_privs_are('public', 'store_settings', 'authenticated', array['SELECT']::name[],
  'authenticated has only table-wide SELECT on store_settings (UPDATE is per column)');
select table_privs_are('public', 'store_closures', 'anon', array['SELECT']::name[],
  'anon can only SELECT store_closures');
select table_privs_are('public', 'store_closures', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']::name[],
  'authenticated can write store_closures (RLS limits writes to admins)');

-- Tests 13-15: singleton (AC2).
select is((select count(*)::int from public.store_settings), 1, 'store_settings has exactly one row');
select throws_ok(
  $$insert into public.store_settings (id) values (2)$$,
  '23514', 'new row for relation "store_settings" violates check constraint "store_settings_id_singleton"',
  'a second row with another id is rejected'
);
select throws_ok(
  $$insert into public.store_settings default values$$,
  '23505', 'duplicate key value violates unique constraint "store_settings_pkey"',
  'a second row with the default id is rejected'
);

-- Tests 16-25: constraints.
select throws_ok(
  $$update public.store_settings set contact_email = 'not-an-email'$$,
  '23514', 'new row for relation "store_settings" violates check constraint "store_settings_contact_email_format"',
  'contact_email must look like an email address'
);
select throws_ok(
  $$update public.store_settings set social_links = '{"instagram":"http://instagram.com/x"}'$$,
  '23514', 'new row for relation "store_settings" violates check constraint "store_settings_social_links_valid"',
  'social links must be https URLs'
);
select throws_ok(
  $$update public.store_settings set pickup_slot_minutes = 2$$,
  '23514', 'new row for relation "store_settings" violates check constraint "store_settings_pickup_slot_minutes_range"',
  'pickup_slot_minutes must be between 5 and 240'
);
select throws_ok(
  $$update public.store_settings set max_orders_per_slot = 0$$,
  '23514', 'new row for relation "store_settings" violates check constraint "store_settings_max_orders_per_slot_positive"',
  'max_orders_per_slot must be positive'
);
select throws_ok(
  $$insert into public.store_closures (location_id, closure_date, all_day, starts_at, ends_at)
    values ('10ca7100-0000-4000-8000-000000000001', '2999-01-01', true, '10:00', '11:00')$$,
  '23514', 'new row for relation "store_closures" violates check constraint "store_closures_all_day_matches_times"',
  'an all-day closure cannot have times'
);
select throws_ok(
  $$insert into public.store_closures (location_id, closure_date, all_day, starts_at, ends_at)
    values ('10ca7100-0000-4000-8000-000000000001', '2999-01-01', false, '22:00', '02:00')$$,
  '23514', 'new row for relation "store_closures" violates check constraint "store_closures_time_range_order"',
  'a time-range closure must start before it ends (no overnight closure)'
);
select throws_ok(
  $$update public.locations set hours = '{"mon":[{"open":"11:00","close":"25:00"}]}'
    where id = '10ca7100-0000-4000-8000-000000000001'$$,
  '23514', 'new row for relation "locations" violates check constraint "locations_hours_valid"',
  'hours reject a time that is not HH:MM'
);
select throws_ok(
  $$update public.locations set hours = '{"monday":[{"open":"11:00","close":"14:00"}]}'
    where id = '10ca7100-0000-4000-8000-000000000001'$$,
  '23514', 'new row for relation "locations" violates check constraint "locations_hours_valid"',
  'hours reject an unknown weekday key'
);
select throws_ok(
  $$update public.locations set hours = '{"mon":[{"open":"11:00","close":"11:00"}]}'
    where id = '10ca7100-0000-4000-8000-000000000001'$$,
  '23514', 'new row for relation "locations" violates check constraint "locations_hours_valid"',
  'hours reject a range that opens and closes at the same time'
);
select ok(
  (select not convalidated from pg_constraint where conname = 'locations_hours_valid'),
  'locations_hours_valid is NOT VALID (existing rows are audited before validation)'
);

-- Fixtures ----------------------------------------------------------------
-- Store A: two Monday ranges, an overnight Friday, Saturday with an overnight second range,
-- Sunday. Store B: no hours.
insert into public.locations (id, name, address, latitude, longitude, timezone, hours) values
  ('13000000-0000-4000-8000-000000000011', 'Test 13 store A', 'Test address', 53.5, -113.5, 'America/Edmonton',
   '{"mon":[{"open":"11:00","close":"14:00"},{"open":"17:00","close":"21:00"}],
     "fri":[{"open":"18:00","close":"02:00"}],
     "sat":[{"open":"09:00","close":"17:00"},{"open":"22:00","close":"02:30"}],
     "sun":[{"open":"09:00","close":"17:00"}]}'),
  ('13000000-0000-4000-8000-000000000012', 'Test 13 store B', 'Test address', 53.5, -113.5, 'America/Edmonton', '{}'),
  ('13000000-0000-4000-8000-000000000013', 'Test 13 store C', 'Test address', 43.65, -79.38, 'America/Toronto',
   '{"sat":[{"open":"09:00","close":"17:00"},{"open":"22:00","close":"02:30"}],
     "sun":[{"open":"09:00","close":"17:00"}]}');

update public.store_settings
set location_id = '13000000-0000-4000-8000-000000000011',
    contact_email = 'test13@example.test',
    social_links = '{"instagram":"https://instagram.com/test13"}',
    max_orders_per_slot = 8;

insert into public.store_closures (location_id, closure_date, reason, all_day, starts_at, ends_at) values
  ('13000000-0000-4000-8000-000000000011', '2027-06-18', 'Test closed Friday', true, null, null),
  ('13000000-0000-4000-8000-000000000011', '2027-06-20', 'Test closed Sunday', true, null, null),
  ('13000000-0000-4000-8000-000000000011', '2027-06-21', 'Test private event', false, '12:00', '13:00'),
  ('13000000-0000-4000-8000-000000000011', '2027-06-14', 'Test early close', false, '20:00', '24:00'),
  ('13000000-0000-4000-8000-000000000012', '2027-06-28', 'Test other store', true, null, null);

-- Tests 26-31: anon (AC2).
select pg_temp.act_anon();
set local role anon;

select results_eq(
  $$select location_id, name, contact_email, social_links, pickup_lead_time_minutes, pickup_slot_minutes
    from public.store_public$$,
  $$values ('13000000-0000-4000-8000-000000000011'::uuid, 'Test 13 store A', 'test13@example.test',
            '{"instagram":"https://instagram.com/test13"}'::jsonb, 15, 15)$$,
  'anon reads the public store fields through store_public'
);
select throws_ok(
  $$select max_orders_per_slot from public.store_settings$$,
  '42501', 'permission denied for table store_settings',
  'anon cannot read store_settings columns that store_public does not show'
);
select throws_ok(
  $$select * from public.store_settings$$,
  '42501', 'permission denied for table store_settings',
  'anon cannot select every store_settings column'
);
select throws_ok(
  $$update public.store_settings set pickup_slot_minutes = 30$$,
  '42501', 'permission denied for table store_settings',
  'anon cannot update store_settings'
);
select throws_ok(
  $$insert into public.store_closures (location_id, closure_date) values ('13000000-0000-4000-8000-000000000011', '2999-01-01')$$,
  '42501', 'permission denied for table store_closures',
  'anon cannot add a closure'
);
select is(
  (select count(*)::int from public.store_closures where location_id = '13000000-0000-4000-8000-000000000011'),
  4,
  'anon can read closures'
);

-- Tests 32-35: a customer reads everything but writes nothing.
reset role;
select pg_temp.act_as('13000000-0000-4000-8000-000000000001', 'customer');
set local role authenticated;

select is((select max_orders_per_slot from public.store_settings), 8, 'a customer can read every store_settings column');
select lives_ok(
  $$update public.store_settings set pickup_slot_minutes = 30$$,
  'a customer update runs (RLS filters it to no rows)'
);
select throws_ok(
  $$insert into public.store_closures (location_id, closure_date) values ('13000000-0000-4000-8000-000000000011', '2999-01-01')$$,
  '42501', 'new row violates row-level security policy for table "store_closures"',
  'a customer cannot add a closure'
);
reset role;
select is((select pickup_slot_minutes from public.store_settings), 15, 'the customer update changed nothing');

-- Tests 36-38: staff (not admin) are refused like customers.
select pg_temp.act_as('13000000-0000-4000-8000-000000000003', 'staff');
set local role authenticated;
select lives_ok(
  $$update public.store_settings set pickup_slot_minutes = 30$$,
  'a staff update runs (RLS filters it to no rows)'
);
select throws_ok(
  $$insert into public.store_closures (location_id, closure_date) values ('13000000-0000-4000-8000-000000000011', '2999-01-01')$$,
  '42501', 'new row violates row-level security policy for table "store_closures"',
  'staff cannot add a closure'
);
reset role;
select is((select pickup_slot_minutes from public.store_settings), 15, 'the staff update changed nothing');

-- Tests 39-45: an admin updates settings and manages closures, but cannot add or delete the row.
select pg_temp.act_as('13000000-0000-4000-8000-000000000002', 'admin');
set local role authenticated;

select lives_ok(
  $$update public.store_settings set pickup_slot_minutes = 20, updated_at = now()$$,
  'an admin can update store_settings'
);
select is((select pickup_slot_minutes from public.store_settings), 20, 'the admin update is applied');
select throws_ok(
  $$insert into public.store_settings (id) values (1)$$,
  '42501', 'permission denied for table store_settings',
  'an admin cannot insert a store_settings row'
);
select throws_ok(
  $$delete from public.store_settings$$,
  '42501', 'permission denied for table store_settings',
  'an admin cannot delete the store_settings row'
);
select lives_ok(
  $$insert into public.store_closures (id, location_id, closure_date, reason)
    values ('13000000-0000-4000-8000-000000000099', '13000000-0000-4000-8000-000000000011', '2999-12-25', 'Test holiday')$$,
  'an admin can add a closure'
);
select results_eq(
  $$update public.store_closures set reason = 'Test holiday moved', updated_at = now()
    where id = '13000000-0000-4000-8000-000000000099' returning reason$$,
  $$values ('Test holiday moved')$$,
  'an admin can update a closure'
);
select lives_ok(
  $$delete from public.store_closures where id = '13000000-0000-4000-8000-000000000099'$$,
  'an admin can delete a closure'
);
reset role;

-- Tests 46-47: function properties.
select ok(
  (select bool_and(not prosecdef and proconfig = array['search_path=""'])
     from pg_proc where oid in ('public.is_store_open(timestamptz)'::regprocedure,
                                'public.next_open_at(timestamptz)'::regprocedure)),
  'is_store_open and next_open_at run as the caller with an empty search_path'
);
select ok(
  has_function_privilege('anon', 'public.is_store_open(timestamptz)', 'execute')
  and has_function_privilege('anon', 'public.next_open_at(timestamptz)', 'execute'),
  'anon may call is_store_open and next_open_at'
);

-- Tests 48-65: is_store_open as anon (AC1).
select pg_temp.act_anon();
set local role anon;

-- Normal hours (Monday 2027-06-07, Tuesday 2027-06-08).
select ok(public.is_store_open('2027-06-07 18:00Z'), 'open: Mon 12:00, inside the first range');
select ok(not public.is_store_open('2027-06-07 21:00Z'), 'closed: Mon 15:00, between ranges');
select ok(public.is_store_open('2027-06-07 23:00Z'), 'open: Mon 17:00, the open time counts as open');
select ok(not public.is_store_open('2027-06-08 03:00Z'), 'closed: Mon 21:00, the close time counts as closed');
select ok(not public.is_store_open('2027-06-08 18:00Z'), 'closed: Tue 12:00, no hours that day');

-- A range crossing midnight (Friday 2027-06-11 18:00 to Saturday 02:00).
select ok(public.is_store_open('2027-06-12 05:30Z'), 'open: Fri 23:30');
select ok(public.is_store_open('2027-06-12 07:30Z'), 'open: Sat 01:30, after midnight in Friday''s range');
select ok(not public.is_store_open('2027-06-12 08:00Z'), 'closed: Sat 02:00, the overnight range has ended');

-- Closures.
select ok(not public.is_store_open('2027-06-19 05:30Z'), 'closed: Fri 23:30 on an all-day closure');
select ok(not public.is_store_open('2027-06-19 07:30Z'), 'closed: Sat 01:30, after midnight in a closed Friday''s range');
select ok(public.is_store_open('2027-06-20 07:30Z'), 'open: Sun 01:30 on a closed Sunday, Saturday''s overnight range still runs');
select ok(not public.is_store_open('2027-06-20 18:00Z'), 'closed: Sun 12:00 on an all-day closure');
select ok(not public.is_store_open('2027-06-21 18:30Z'), 'closed: Mon 12:30 inside a time-range closure');
select ok(public.is_store_open('2027-06-21 17:30Z'), 'open: Mon 11:30 before the time-range closure');
select ok(public.is_store_open('2027-06-21 19:00Z'), 'open: Mon 13:00, the closure end is exclusive');
select ok(public.is_store_open('2027-06-28 18:00Z'), 'open: Mon 12:00, the closure on that date belongs to another store');
select ok(not public.is_store_open('2027-06-15 02:30Z'), 'closed: Mon 20:30, inside a closure that ends at 24:00');
select ok(
  not public.is_store_open(null) and public.next_open_at(null) is null,
  'a NULL time is closed and has no next opening'
);

-- Tests 66-70: next_open_at (store A).
select is(public.next_open_at('2027-06-07 18:00Z'), '2027-06-07 18:00Z'::timestamptz, 'next_open_at returns the time given when open');
select is(public.next_open_at('2027-06-07 21:00Z'), '2027-06-07 23:00Z'::timestamptz, 'next_open_at: Mon 15:00 -> Mon 17:00');
select is(public.next_open_at('2027-06-08 18:00Z'), '2027-06-12 00:00Z'::timestamptz, 'next_open_at: Tue 12:00 -> Fri 18:00');
select is(public.next_open_at('2027-06-21 18:30Z'), '2027-06-21 19:00Z'::timestamptz, 'next_open_at: inside a time-range closure -> its end');
select is(public.next_open_at('2027-06-18 23:00Z'), '2027-06-19 15:00Z'::timestamptz, 'next_open_at skips a closed Friday and its overnight part');

-- Tests 71-81: both DST change dates, store C in America/Toronto.
reset role;
update public.store_settings set location_id = '13000000-0000-4000-8000-000000000013';
select pg_temp.act_anon();
set local role anon;

-- Spring change, Sunday 2027-03-14.
select ok(not public.is_store_open('2027-03-13 13:30Z'), 'closed: Sat 08:30 EST, before opening');
select ok(public.is_store_open('2027-03-14 06:30Z'), 'open: Sun 01:30 EST, in Saturday''s overnight range');
select ok(not public.is_store_open('2027-03-14 07:15Z'), 'closed: Sun 03:15 EDT, just after the change');
select ok(public.is_store_open('2027-03-14 13:30Z'), 'open: Sun 09:30 EDT (the old offset would say 08:30, closed)');

-- Autumn change, Sunday 2027-11-07.
select ok(public.is_store_open('2027-11-07 05:30Z'), 'open: Sun 01:30 EDT, first pass of the repeated hour');
select ok(public.is_store_open('2027-11-07 06:30Z'), 'open: Sun 01:30 EST, second pass of the repeated hour');
select ok(not public.is_store_open('2027-11-07 07:45Z'), 'closed: Sun 02:45 EST, the overnight range has ended');
select ok(not public.is_store_open('2027-11-07 13:30Z'), 'closed: Sun 08:30 EST (the old offset would say 09:30, open)');
select ok(public.is_store_open('2027-11-07 14:30Z'), 'open: Sun 09:30 EST');

select is(public.next_open_at('2027-03-14 07:15Z'), '2027-03-14 13:00Z'::timestamptz, 'next_open_at across the spring change: Sun 09:00 EDT');
select is(public.next_open_at('2027-11-07 07:45Z'), '2027-11-07 14:00Z'::timestamptz, 'next_open_at across the autumn change: Sun 09:00 EST');

-- Tests 82-86: edge cases (as postgres, then anon again).
reset role;
update public.store_settings set location_id = '13000000-0000-4000-8000-000000000012';
select ok(
  not public.is_store_open('2027-06-07 18:00Z') and public.next_open_at('2027-06-07 18:00Z') is null,
  'a store with no hours is never open and has no next opening'
);
update public.store_settings set location_id = null;
select ok(
  not public.is_store_open('2027-06-07 18:00Z') and public.next_open_at('2027-06-07 18:00Z') is null,
  'with no store set, the store is closed and has no next opening'
);

-- Openings inside the DST transitions (store C, America/Toronto).
update public.store_settings set location_id = '13000000-0000-4000-8000-000000000013';
update public.locations
set hours = '{"sun":[{"open":"02:30","close":"05:00"}]}'
where id = '13000000-0000-4000-8000-000000000013';
select is(
  public.next_open_at('2027-03-14 06:30Z'), '2027-03-14 07:00Z'::timestamptz,
  'a 02:30 opening on the spring change day opens when the clocks jump (03:00 EDT)'
);
update public.locations
set hours = '{"sun":[{"open":"01:30","close":"05:00"}]}'
where id = '13000000-0000-4000-8000-000000000013';
select is(
  public.next_open_at('2027-11-07 05:00Z'), '2027-11-07 05:30Z'::timestamptz,
  'a 01:30 opening on the autumn change day opens at the first 01:30 (EDT)'
);
update public.locations
set hours = '{"sun":[{"open":"00:30","close":"05:00"}]}'
where id = '13000000-0000-4000-8000-000000000013';
insert into public.store_closures (location_id, closure_date, reason, all_day, starts_at, ends_at)
values ('13000000-0000-4000-8000-000000000013', '2027-03-14', 'Test night closure', false, '00:00', '02:30');
select is(
  public.next_open_at('2027-03-14 05:30Z'), '2027-03-14 07:00Z'::timestamptz,
  'a closure ending at 02:30 on the spring change day reopens when the clocks jump (03:00 EDT)'
);

select * from finish();
rollback;
