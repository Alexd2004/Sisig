-- pgTAP tests for public.offer_claims and public.claim_offer (DATA-05): no client writes
-- (AC4), server-side eligibility, idempotency, and the per-member limit and total cap that
-- the database enforces on every insert path.
-- Domain errors assert the DATA-13 SQLSTATE and the code as the message; eligibility
-- refusals also assert the reason in the JSON hint.
--
-- Fixtures use ids 18200000-... and titles starting with "Test 18c". Runs as postgres;
-- everything is rolled back at the end.

begin;
select plan(45);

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

-- SQLSTATE, message and hint of the error a statement raises, as one string.
create or replace function pg_temp.error_of(p_sql text)
returns text language plpgsql as $$
declare
  v_state text;
  v_message text;
  v_hint text;
begin
  execute p_sql;
  return 'no error';
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_hint = pg_exception_hint;
  return v_state || '|' || v_message || '|' || coalesce(v_hint, '');
end $$;

-- The callers below run as authenticated, so the helpers must be callable by it.
grant execute on function pg_temp.error_of(text) to authenticated;

-- Fixtures -----------------------------------------------------------------

insert into auth.users (id, email) values
  ('18200000-0000-4000-8000-000000000001', 'claims-member1@example.test'),
  ('18200000-0000-4000-8000-000000000002', 'claims-member2@example.test'),
  ('18200000-0000-4000-8000-000000000003', 'claims-member3@example.test'),
  ('18200000-0000-4000-8000-000000000004', 'claims-staff@example.test');

-- member2 and member3 are long-standing members; member1 joined today.
update public.profiles set created_at = now() - interval '400 days'
 where id in ('18200000-0000-4000-8000-000000000002', '18200000-0000-4000-8000-000000000003');

insert into public.locations (id, name, address, latitude, longitude) values
  ('18200000-0000-4000-8000-000000000011', 'Test store 18c', 'Test address, Edmonton, AB', 53.5, -113.5);

-- member3 bought something 5 days ago.
insert into public.points_ledger (user_id, location_id, delta, source_type, idempotency_key, created_at) values
  ('18200000-0000-4000-8000-000000000003', '18200000-0000-4000-8000-000000000011', 10, 'pos_purchase', 'test-18c-purchase', now() - interval '5 days');

insert into public.offers
  (id, title, offer_type, config, is_active, starts_at, ends_at, archived_at, per_user_limit, total_cap,
   claim_validity_days, audience, audience_params)
values
  ('18200000-0000-4000-8000-000000000101', 'Test 18c basic', 'percent_off', '{"percent": 10}', true, null, '2999-01-01', null, 1, null, 7, 'all', '{}'),
  ('18200000-0000-4000-8000-000000000102', 'Test 18c two each', 'percent_off', '{"percent": 10}', true, null, null, null, 2, null, null, 'all', '{}'),
  ('18200000-0000-4000-8000-000000000103', 'Test 18c capped', 'percent_off', '{"percent": 10}', true, null, null, null, 1, 1, null, 'all', '{}'),
  ('18200000-0000-4000-8000-000000000104', 'Test 18c until end', 'percent_off', '{"percent": 10}', true, null, '2999-06-01', null, 1, null, null, 'all', '{}'),
  ('18200000-0000-4000-8000-000000000111', 'Test 18c inactive', 'percent_off', '{"percent": 10}', false, null, null, null, 1, null, null, 'all', '{}'),
  ('18200000-0000-4000-8000-000000000112', 'Test 18c archived', 'percent_off', '{"percent": 10}', true, null, null, now(), 1, null, null, 'all', '{}'),
  ('18200000-0000-4000-8000-000000000113', 'Test 18c future', 'percent_off', '{"percent": 10}', true, '2999-01-01', null, null, 1, null, null, 'all', '{}'),
  ('18200000-0000-4000-8000-000000000114', 'Test 18c ended', 'percent_off', '{"percent": 10}', true, null, now() - interval '1 second', null, 1, null, null, 'all', '{}'),
  ('18200000-0000-4000-8000-000000000121', 'Test 18c new members', 'percent_off', '{"percent": 10}', true, null, null, null, 1, null, null, 'new_members', '{"days": 30}'),
  ('18200000-0000-4000-8000-000000000122', 'Test 18c birthday', 'percent_off', '{"percent": 10}', true, null, null, null, 1, null, null, 'birthday_month', '{}'),
  ('18200000-0000-4000-8000-000000000123', 'Test 18c inactive members', 'percent_off', '{"percent": 10}', true, null, null, null, 1, null, null, 'inactive', '{"days": 30}'),
  ('18200000-0000-4000-8000-000000000124', 'Test 18c inactive 30.0', 'percent_off', '{"percent": 10}', true, null, null, null, 1, null, null, 'inactive', '{"days": 30.0}');

-- member1's birthday is this month in the chain's time zone, member2's is next month.
update public.profiles
   set birthday_month = extract(month from now() at time zone 'America/Edmonton')::int, birthday_day = 1
 where id = '18200000-0000-4000-8000-000000000001';
update public.profiles
   set birthday_month = extract(month from now() at time zone 'America/Edmonton')::int % 12 + 1, birthday_day = 1
 where id = '18200000-0000-4000-8000-000000000002';

-- Tests 1-10: structure, grants and policies (AC4).
select columns_are(
  'public', 'offer_claims',
  array[
    'id', 'offer_id', 'user_id', 'status', 'claimed_at', 'expires_at', 'redeemed_at', 'redeemed_by',
    'redeemed_channel', 'order_id', 'redemption_code', 'idempotency_key', 'created_at', 'updated_at'
  ],
  'offer_claims has the expected columns'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.offer_claims'::regclass),
  'RLS is enabled on offer_claims'
);

select policies_are(
  'public', 'offer_claims',
  array['Members can view their own claims', 'Staff can view all claims'],
  'offer_claims has read policies only'
);

select table_privs_are('public', 'offer_claims', 'anon', array[]::text[], 'anon has no access to offer_claims');
select table_privs_are('public', 'offer_claims', 'authenticated', array['SELECT'], 'authenticated can only read offer_claims');
select table_privs_are('public', 'offer_claims', 'service_role', array['SELECT'], 'service_role can only read offer_claims');
select function_privs_are('public', 'claim_offer', array['uuid', 'text'], 'anon', array[]::text[], 'anon cannot claim');
select function_privs_are('public', 'claim_offer', array['uuid', 'text'], 'authenticated', array['EXECUTE'], 'members can claim');

select pg_temp.act_as('18200000-0000-4000-8000-000000000001', 'customer');
set local role authenticated;
select throws_ok(
  $$insert into public.offer_claims (offer_id, user_id, redemption_code, idempotency_key)
    values ('18200000-0000-4000-8000-000000000101', '18200000-0000-4000-8000-000000000001', 'T18CHACK', 'test-18c-hack')$$,
  '42501', 'permission denied for table offer_claims',
  'a member cannot insert a claim directly'
);
select throws_ok(
  $$update public.offer_claims set status = 'redeemed' where user_id = '18200000-0000-4000-8000-000000000001'$$,
  '42501', 'permission denied for table offer_claims',
  'a member cannot update claims'
);

-- Tests 11-17: a successful claim and idempotency.
select results_eq(
  $$select status::text, user_id, offer_id, expires_at = claimed_at + interval '7 days', redemption_code ~ '^[A-HJKMNP-Z2-9]{8}$'
      from public.claim_offer('18200000-0000-4000-8000-000000000101', 'test-18c-k1')$$,
  $$values ('claimed', '18200000-0000-4000-8000-000000000001'::uuid, '18200000-0000-4000-8000-000000000101'::uuid, true, true)$$,
  'claim_offer returns a claimed row for the caller with an 8-character code, valid for claim_validity_days'
);

select is(
  (select id from public.claim_offer('18200000-0000-4000-8000-000000000101', 'test-18c-k1')),
  (select id from public.offer_claims where idempotency_key = 'test-18c-k1'),
  'a retry with the same key returns the same claim'
);

select throws_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000102', 'test-18c-k1')$$,
  'SS009', 'IDEMPOTENCY_CONFLICT',
  'the same key on another offer is a conflict'
);

select is(
  pg_temp.error_of($$select public.claim_offer('18200000-0000-4000-8000-000000000111', 'test-18c-k1')$$),
  'SS004|OFFER_NOT_ELIGIBLE|{"code": "OFFER_NOT_ELIGIBLE", "context": {"reason": "not_available"}}',
  'a reused key on a hidden offer does not reveal that the offer exists'
);

select throws_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000101', 'test-18c-k2')$$,
  'SS006', 'OFFER_LIMIT_REACHED',
  'a second claim over per_user_limit 1 is refused'
);

select is(
  (select expires_at from public.claim_offer('18200000-0000-4000-8000-000000000104', 'test-18c-k3')),
  '2999-06-01'::timestamptz,
  'without claim_validity_days a claim expires when the offer ends'
);
reset role;

select is(
  (select claimed_count from public.offers where id = '18200000-0000-4000-8000-000000000101'),
  1,
  'claimed_count counts the claim once, retries included'
);

-- Tests 18-22: limits and cap.
select pg_temp.act_as('18200000-0000-4000-8000-000000000001', 'customer');
set local role authenticated;
select lives_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000102', 'test-18c-k4');
    select public.claim_offer('18200000-0000-4000-8000-000000000102', 'test-18c-k5')$$,
  'per_user_limit 2 allows two claims'
);
select throws_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000102', 'test-18c-k6')$$,
  'SS006', 'OFFER_LIMIT_REACHED',
  'the third claim is refused'
);
select lives_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000103', 'test-18c-k7')$$,
  'the first claim of a capped offer succeeds'
);
reset role;

select pg_temp.act_as('18200000-0000-4000-8000-000000000002', 'customer');
set local role authenticated;
select throws_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000103', 'test-18c-k8')$$,
  'SS005', 'OFFER_CAP_REACHED',
  'another member is refused once total_cap is reached'
);
reset role;

select throws_ok(
  $$insert into public.offer_claims (offer_id, user_id, redemption_code, idempotency_key)
    values ('18200000-0000-4000-8000-000000000101', '18200000-0000-4000-8000-000000000001', 'T18CDIRECT', 'test-18c-direct')$$,
  'SS006', 'OFFER_LIMIT_REACHED',
  'the limit holds for a direct insert too, not only for the RPC'
);

-- Tests 23-28: offer eligibility.
select pg_temp.act_as('18200000-0000-4000-8000-000000000001', 'customer');
set local role authenticated;
select is(
  pg_temp.error_of($$select public.claim_offer('18200000-0000-4000-8000-000000000111', 'test-18c-e1')$$),
  'SS004|OFFER_NOT_ELIGIBLE|{"code": "OFFER_NOT_ELIGIBLE", "context": {"reason": "not_available"}}',
  'an inactive offer cannot be claimed, and the reason does not reveal why'
);
select is(
  pg_temp.error_of($$select public.claim_offer('18200000-0000-4000-8000-000000000112', 'test-18c-e2')$$),
  'SS004|OFFER_NOT_ELIGIBLE|{"code": "OFFER_NOT_ELIGIBLE", "context": {"reason": "not_available"}}',
  'an archived offer cannot be claimed'
);
select is(
  pg_temp.error_of($$select public.claim_offer('18200000-0000-4000-8000-000000000113', 'test-18c-e3')$$),
  'SS004|OFFER_NOT_ELIGIBLE|{"code": "OFFER_NOT_ELIGIBLE", "context": {"reason": "not_available"}}',
  'an offer that has not started cannot be claimed'
);
select is(
  pg_temp.error_of($$select public.claim_offer('18200000-0000-4000-8000-000000000114', 'test-18c-e4')$$),
  'SS004|OFFER_NOT_ELIGIBLE|{"code": "OFFER_NOT_ELIGIBLE", "context": {"reason": "ended"}}',
  'an ended offer cannot be claimed'
);
select is(
  pg_temp.error_of($$select public.claim_offer('18200000-0000-4000-8000-0000000001ff', 'test-18c-e5')$$),
  'SS004|OFFER_NOT_ELIGIBLE|{"code": "OFFER_NOT_ELIGIBLE", "context": {"reason": "not_available"}}',
  'an unknown offer gets the same answer as a hidden one'
);
reset role;

-- The basic offer ends; the member's retry still returns the claim they made.
update public.offers set ends_at = now() - interval '1 second' where id = '18200000-0000-4000-8000-000000000101';
select pg_temp.act_as('18200000-0000-4000-8000-000000000001', 'customer');
set local role authenticated;
select is(
  (select idempotency_key from public.claim_offer('18200000-0000-4000-8000-000000000101', 'test-18c-k1')),
  'test-18c-k1',
  'a retry after the offer ended still returns the existing claim'
);

-- Tests 29-37: audiences, from the database only.
select lives_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000121', 'test-18c-a1')$$,
  'a member who joined today can claim a new_members offer'
);
select lives_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000122', 'test-18c-a2')$$,
  'a member whose birthday month is this month can claim a birthday offer'
);
select is(
  pg_temp.error_of($$select public.claim_offer('18200000-0000-4000-8000-000000000123', 'test-18c-a3')$$),
  'SS004|OFFER_NOT_ELIGIBLE|{"code": "OFFER_NOT_ELIGIBLE", "context": {"reason": "audience"}}',
  'a member who joined today is not inactive'
);
reset role;

select pg_temp.act_as('18200000-0000-4000-8000-000000000002', 'customer');
set local role authenticated;
select is(
  pg_temp.error_of($$select public.claim_offer('18200000-0000-4000-8000-000000000121', 'test-18c-a4')$$),
  'SS004|OFFER_NOT_ELIGIBLE|{"code": "OFFER_NOT_ELIGIBLE", "context": {"reason": "audience"}}',
  'a member who joined 400 days ago is not a new member'
);
select is(
  pg_temp.error_of($$select public.claim_offer('18200000-0000-4000-8000-000000000122', 'test-18c-a5')$$),
  'SS004|OFFER_NOT_ELIGIBLE|{"code": "OFFER_NOT_ELIGIBLE", "context": {"reason": "audience"}}',
  'a member whose birthday is next month cannot claim a birthday offer'
);
select lives_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000123', 'test-18c-a6')$$,
  'a long-standing member with no recent activity can claim an inactive offer'
);
select lives_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000124', 'test-18c-a9')$$,
  'days written as 30.0 work (the validator accepts it as an integer)'
);
reset role;

select pg_temp.act_as('18200000-0000-4000-8000-000000000003', 'customer');
set local role authenticated;
select is(
  pg_temp.error_of($$select public.claim_offer('18200000-0000-4000-8000-000000000123', 'test-18c-a7')$$),
  'SS004|OFFER_NOT_ELIGIBLE|{"code": "OFFER_NOT_ELIGIBLE", "context": {"reason": "audience"}}',
  'a member who bought something 5 days ago is not inactive'
);
select is(
  pg_temp.error_of($$select public.claim_offer('18200000-0000-4000-8000-000000000122', 'test-18c-a8')$$),
  'SS004|OFFER_NOT_ELIGIBLE|{"code": "OFFER_NOT_ELIGIBLE", "context": {"reason": "audience"}}',
  'a member without a birthday cannot claim a birthday offer'
);

-- Tests 38-40: who sees which claims.
select is(
  (select count(*)::int from public.offer_claims where idempotency_key like 'test-18c-%'),
  0,
  'a member with no claims sees none'
);
reset role;

select pg_temp.act_as('18200000-0000-4000-8000-000000000001', 'customer');
set local role authenticated;
select set_eq(
  $$select user_id from public.offer_claims where idempotency_key like 'test-18c-%'$$,
  array['18200000-0000-4000-8000-000000000001'::uuid],
  'a member sees only their own claims'
);
reset role;

select pg_temp.act_as('18200000-0000-4000-8000-000000000004', 'staff');
set local role authenticated;
select is(
  (select count(distinct user_id)::int from public.offer_claims where idempotency_key like 'test-18c-%'),
  2,
  'staff see every member''s claims'
);
reset role;

-- Tests 41-45: callers and inputs the RPC refuses.
select pg_temp.act_anon();
set local role anon;
select throws_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000102', 'test-18c-x1')$$,
  '42501', 'permission denied for function claim_offer',
  'anon cannot call claim_offer'
);
select throws_ok(
  $$select count(*) from public.offer_claims$$,
  '42501', 'permission denied for table offer_claims',
  'anon cannot read claims'
);
reset role;

select set_config('request.jwt.claims', json_build_object('role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;
select throws_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000102', 'test-18c-x2')$$,
  '42501', 'claim_offer requires a signed-in member',
  'a token without a user cannot claim'
);
reset role;

select pg_temp.act_as('18200000-0000-4000-8000-000000000002', 'customer');
set local role authenticated;
select throws_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000102', '  ')$$,
  '22023', 'p_idempotency_key must be 1 to 128 characters',
  'a blank idempotency key is refused'
);
select throws_ok(
  $$select public.claim_offer('18200000-0000-4000-8000-000000000102', repeat('k', 129))$$,
  '22023', 'p_idempotency_key must be 1 to 128 characters',
  'an over-long idempotency key is refused'
);
reset role;

select * from finish();
rollback;
