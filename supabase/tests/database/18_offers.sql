-- pgTAP tests for public.offers (DATA-05): row rules (AC2), the material-field lock (AC3),
-- reads (live offers for everyone, every offer for staff) and admin-only writes.
-- Rejected writes assert the SQLSTATE and the message. A customer UPDATE that RLS filters
-- to zero rows raises no error, so a check as postgres afterwards proves nothing changed.
--
-- Fixtures use ids 18100000-... and titles starting with "Test 18b". Runs as postgres;
-- everything is rolled back at the end.

begin;
select plan(39);

-- Helpers ------------------------------------------------------------------

-- Act as an authenticated user with the given app_role claim (as the access token hook sets it).
create or replace function pg_temp.act_as(p_uid uuid, p_app_role text)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'app_role', p_app_role)::text, true);
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
end $$;

-- Act as a request that carries only the publishable key.
create or replace function pg_temp.act_anon()
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

-- Fixtures -----------------------------------------------------------------

insert into auth.users (id, email) values
  ('18100000-0000-4000-8000-000000000001', 'offers-member@example.test'),
  ('18100000-0000-4000-8000-000000000002', 'offers-member2@example.test'),
  ('18100000-0000-4000-8000-000000000003', 'offers-staff@example.test'),
  ('18100000-0000-4000-8000-000000000004', 'offers-admin@example.test');

-- Visibility fixtures: one live offer and one per reason to hide it.
insert into public.offers (id, title, offer_type, config, is_active, starts_at, ends_at, archived_at) values
  ('18100000-0000-4000-8000-000000000101', 'Test 18b live', 'percent_off', '{"percent": 10}', true, now() - interval '1 day', now() + interval '1 day', null),
  ('18100000-0000-4000-8000-000000000102', 'Test 18b inactive', 'percent_off', '{"percent": 10}', false, null, null, null),
  ('18100000-0000-4000-8000-000000000103', 'Test 18b future', 'percent_off', '{"percent": 10}', true, now() + interval '1 day', null, null),
  ('18100000-0000-4000-8000-000000000104', 'Test 18b ended', 'percent_off', '{"percent": 10}', true, null, now() - interval '1 second', null),
  ('18100000-0000-4000-8000-000000000105', 'Test 18b archived', 'percent_off', '{"percent": 10}', true, null, null, now());

-- Material-lock fixtures (inactive, so they do not change the visibility sets): one offer
-- with two claims, one without.
insert into public.offers (id, title, offer_type, config, per_user_limit, claimed_count) values
  ('18100000-0000-4000-8000-000000000111', 'Test 18b claimed', 'amount_off', '{"amount_cents": 500}', 1, 7),
  ('18100000-0000-4000-8000-000000000112', 'Test 18b unclaimed', 'amount_off', '{"amount_cents": 500}', 1, 0);

-- Tests 1-8: structure, policies and grants.
select columns_are(
  'public', 'offers',
  array[
    'id', 'title', 'description', 'terms', 'image_path', 'offer_type', 'config',
    'min_spend_cents', 'starts_at', 'ends_at', 'audience', 'audience_params', 'per_user_limit',
    'total_cap', 'claimed_count', 'claim_validity_days', 'redeemable_channels', 'is_active',
    'sort_order', 'archived_at', 'created_at', 'updated_at'
  ],
  'offers has the expected columns'
);

select is(
  (select claimed_count from public.offers where id = '18100000-0000-4000-8000-000000000111'),
  0,
  'claimed_count always starts at 0, whatever the insert says'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.offers'::regclass),
  'RLS is enabled on offers'
);

select policies_are(
  'public', 'offers',
  array[
    'Anyone can view live offers',
    'Staff can view all offers',
    'Admins can insert offers',
    'Admins can update offers'
  ],
  'offers has exactly the read and admin write policies'
);

select table_privs_are('public', 'offers', 'anon', array['SELECT'], 'anon can only read offers');
select table_privs_are('public', 'offers', 'authenticated', array['SELECT'],
  'authenticated has no table-wide write privilege on offers (writes are per column)');
select column_privs_are('public', 'offers', 'title', 'authenticated', array['INSERT', 'SELECT', 'UPDATE'],
  'authenticated may insert and update the editable columns');
select column_privs_are('public', 'offers', 'claimed_count', 'authenticated', array['SELECT'],
  'authenticated cannot write claimed_count');

-- Tests 9-17: row rules (AC2 and the ticket's edge cases).
select throws_ok(
  $$insert into public.offers (title, offer_type, config, starts_at, ends_at)
    values ('Test 18b window', 'percent_off', '{"percent": 10}', '2999-01-02', '2999-01-01')$$,
  '23514', 'new row for relation "offers" violates check constraint "offers_window_order"',
  'ends_at before starts_at is rejected'
);

select throws_ok(
  $$insert into public.offers (title, offer_type, config, starts_at, ends_at)
    values ('Test 18b window', 'percent_off', '{"percent": 10}', '2999-01-01', '2999-01-01')$$,
  '23514', 'new row for relation "offers" violates check constraint "offers_window_order"',
  'ends_at equal to starts_at is rejected'
);

select throws_ok(
  $$insert into public.offers (title, offer_type, config, per_user_limit)
    values ('Test 18b limit', 'percent_off', '{"percent": 10}', 0)$$,
  '23514', 'new row for relation "offers" violates check constraint "offers_per_user_limit_positive"',
  'per_user_limit 0 is rejected'
);

select throws_ok(
  $$insert into public.offers (title, offer_type, config, total_cap)
    values ('Test 18b cap', 'percent_off', '{"percent": 10}', 0)$$,
  '23514', 'new row for relation "offers" violates check constraint "offers_total_cap_positive"',
  'total_cap 0 is rejected'
);

select throws_ok(
  $$insert into public.offers (title, offer_type, config, redeemable_channels)
    values ('Test 18b channels', 'percent_off', '{"percent": 10}', '{}')$$,
  '23514', 'new row for relation "offers" violates check constraint "offers_redeemable_channels_not_empty"',
  'an offer must be redeemable somewhere'
);

select throws_ok(
  $$insert into public.offers (title, offer_type, config) values ('  ', 'percent_off', '{"percent": 10}')$$,
  '23514', 'new row for relation "offers" violates check constraint "offers_title_not_blank"',
  'a blank title is rejected'
);

select throws_ok(
  $$insert into public.offers (title, offer_type, config, min_spend_cents)
    values ('Test 18b spend', 'percent_off', '{"percent": 10}', -1)$$,
  '23514', 'new row for relation "offers" violates check constraint "offers_min_spend_cents_non_negative"',
  'a negative min_spend_cents is rejected'
);

select throws_ok(
  $$insert into public.offers (title, offer_type, config, claim_validity_days)
    values ('Test 18b validity', 'percent_off', '{"percent": 10}', 0)$$,
  '23514', 'new row for relation "offers" violates check constraint "offers_claim_validity_days_range"',
  'claim_validity_days 0 is rejected'
);

select results_eq(
  $$select per_user_limit, audience::text, audience_params, redeemable_channels::text[], is_active, min_spend_cents
      from public.offers where id = '18100000-0000-4000-8000-000000000112'$$,
  $$values (1, 'all', '{}'::jsonb, array['counter', 'pickup'], false, 0)$$,
  'defaults: one claim per member, everyone, both channels, inactive, no minimum spend'
);

-- Claims for the material-lock fixture, inserted directly (the claim trigger counts them).
update public.offers set updated_at = '2000-01-01' where id = '18100000-0000-4000-8000-000000000111';
insert into public.offer_claims (offer_id, user_id, redemption_code, idempotency_key) values
  ('18100000-0000-4000-8000-000000000111', '18100000-0000-4000-8000-000000000001', 'T18BCODE1', 'test-18b-1'),
  ('18100000-0000-4000-8000-000000000111', '18100000-0000-4000-8000-000000000002', 'T18BCODE2', 'test-18b-2');

-- Tests 18-26: the material-field lock (AC3), the cap edge case and updated_at.
select results_eq(
  $$select claimed_count, updated_at from public.offers where id = '18100000-0000-4000-8000-000000000111'$$,
  $$values (2, '2000-01-01'::timestamptz)$$,
  'claims increment claimed_count without touching updated_at'
);

select throws_ok(
  $$update public.offers set config = '{"amount_cents": 400}' where id = '18100000-0000-4000-8000-000000000111'$$,
  '55000',
  'offers_material_locked: this offer has claims, so offer_type and config cannot change. Duplicate the offer and archive this one instead',
  'changing config of a claimed offer is refused and says to duplicate it'
);

select throws_ok(
  $$update public.offers set offer_type = 'percent_off', config = '{"percent": 10}' where id = '18100000-0000-4000-8000-000000000111'$$,
  '55000',
  'offers_material_locked: this offer has claims, so offer_type and config cannot change. Duplicate the offer and archive this one instead',
  'changing offer_type of a claimed offer is refused'
);

select lives_ok(
  $$update public.offers set config = '{ "amount_cents" : 500 }' where id = '18100000-0000-4000-8000-000000000111'$$,
  'writing an equal config back is not a change'
);

select throws_ok(
  $$update public.offers set total_cap = 1 where id = '18100000-0000-4000-8000-000000000111'$$,
  '23514', 'new row for relation "offers" violates check constraint "offers_total_cap_not_below_claimed"',
  'the cap cannot go below the claims already made'
);

select lives_ok(
  $$update public.offers
       set title = 'Test 18b claimed (edited)', total_cap = 2, is_active = true, ends_at = '2999-01-01', archived_at = now()
     where id = '18100000-0000-4000-8000-000000000111'$$,
  'other fields of a claimed offer stay editable'
);

select is(
  (select updated_at from public.offers where id = '18100000-0000-4000-8000-000000000111'),
  now(),
  'an edit sets updated_at'
);

select lives_ok(
  $$update public.offers set offer_type = 'percent_off', config = '{"percent": 20}' where id = '18100000-0000-4000-8000-000000000112'$$,
  'offer_type and config of an unclaimed offer can change'
);

select throws_ok(
  $$update public.offers set config = '{"percent": 0}' where id = '18100000-0000-4000-8000-000000000112'$$,
  '23514', 'offers_config_invalid: offer_config.percent.out_of_range',
  'a changed config is validated on update'
);

-- Tests 27-30: reads.
select pg_temp.act_anon();
set local role anon;
select set_eq(
  $$select title from public.offers where title like 'Test 18b%'$$,
  array['Test 18b live'],
  'anon sees only live offers (not inactive, future, ended or archived)'
);
reset role;

select pg_temp.act_as('18100000-0000-4000-8000-000000000001', 'customer');
set local role authenticated;
select set_eq(
  $$select title from public.offers where title like 'Test 18b%'$$,
  array['Test 18b live'],
  'a member sees only live offers, even one they claimed that is now archived'
);
reset role;

select pg_temp.act_as('18100000-0000-4000-8000-000000000003', 'staff');
set local role authenticated;
select is(
  (select count(*)::int from public.offers where title like 'Test 18b%'),
  7,
  'staff see every offer'
);
reset role;

select pg_temp.act_as('18100000-0000-4000-8000-000000000004', 'admin');
set local role authenticated;
select is(
  (select count(*)::int from public.offers where title like 'Test 18b%'),
  7,
  'admins see every offer'
);
reset role;

-- Tests 31-39: writes.
select pg_temp.act_anon();
set local role anon;
select throws_ok(
  $$insert into public.offers (title, offer_type, config) values ('Test 18b anon', 'percent_off', '{"percent": 10}')$$,
  '42501', 'permission denied for table offers',
  'anon cannot create offers'
);
reset role;

select pg_temp.act_as('18100000-0000-4000-8000-000000000001', 'customer');
set local role authenticated;
select throws_ok(
  $$insert into public.offers (title, offer_type, config) values ('Test 18b customer', 'percent_off', '{"percent": 10}')$$,
  '42501', 'new row violates row-level security policy for table "offers"',
  'a customer cannot create offers'
);
update public.offers set title = 'Test 18b hacked' where id = '18100000-0000-4000-8000-000000000101';
reset role;

select is(
  (select title from public.offers where id = '18100000-0000-4000-8000-000000000101'),
  'Test 18b live',
  'a customer update changes nothing'
);

select pg_temp.act_as('18100000-0000-4000-8000-000000000003', 'staff');
set local role authenticated;
select throws_ok(
  $$insert into public.offers (title, offer_type, config) values ('Test 18b staff', 'percent_off', '{"percent": 10}')$$,
  '42501', 'new row violates row-level security policy for table "offers"',
  'staff who are not admins cannot create offers'
);
reset role;

select pg_temp.act_as('18100000-0000-4000-8000-000000000004', 'admin');
set local role authenticated;
select lives_ok(
  $$insert into public.offers (title, offer_type, config, is_active)
    values ('Test 18b by admin', 'bonus_points', '{"flat_points": 50}', true)$$,
  'an admin can create an offer'
);
select lives_ok(
  $$update public.offers set title = 'Test 18b live (admin)', sort_order = 5 where id = '18100000-0000-4000-8000-000000000101'$$,
  'an admin can edit an offer'
);
select throws_ok(
  $$update public.offers set claimed_count = 0 where id = '18100000-0000-4000-8000-000000000111'$$,
  '42501', 'permission denied for table offers',
  'an admin cannot write claimed_count'
);
select throws_ok(
  $$delete from public.offers where id = '18100000-0000-4000-8000-000000000112'$$,
  '42501', 'permission denied for table offers',
  'offers are archived, not deleted'
);
reset role;

select is(
  (select title from public.offers where id = '18100000-0000-4000-8000-000000000101'),
  'Test 18b live (admin)',
  'the admin edit was saved'
);

select * from finish();
rollback;
