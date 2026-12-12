-- pgTAP tests for private.post_points, the points posting engine (LOY-01).
-- Runs as postgres (the function owner). Roles and JWT claims are switched with SET LOCAL
-- inside the transaction, which is rolled back at the end.
-- Real concurrency (many sessions at once) cannot run inside one pgTAP transaction; it is
-- covered by supabase/tests/concurrency/post_points_concurrency.sh.

begin;
select plan(53);

-- Fixtures: plain inserts, not assertions. The auth sign-up trigger creates the profiles.
-- M1 and M3 are members, M2 another member, S a staff member.
insert into auth.users (id, email) values
  ('13000000-0000-4000-8000-000000000001', 'post-m1@example.test'),
  ('13000000-0000-4000-8000-000000000002', 'post-m2@example.test'),
  ('13000000-0000-4000-8000-000000000003', 'post-staff@example.test'),
  ('13000000-0000-4000-8000-000000000004', 'post-m3@example.test');

update public.user_roles set role = 'staff' where user_id = '13000000-0000-4000-8000-000000000003';

insert into public.locations (id, name, address, latitude, longitude) values
  ('13000000-0000-4000-8000-000000000011', 'Test store 13', 'Test address, Edmonton, AB', 53.5, -113.5);

-- A far-future settings version, to prove p_event_at picks the version in effect then.
insert into public.loyalty_settings
  (id, effective_from, label, points_per_dollar, purchase_age_limit_days, redemption_code_ttl_minutes)
values
  ('13000000-0000-4000-8000-000000000021', '2999-01-01', 'Test 13 future version', 2, 14, 15);

-- Tests 1-8: structure and access (AC4). No API role can execute it.
select ok(
  to_regprocedure('private.post_points(uuid, integer, public.points_source_type, text, text, text, jsonb, uuid, boolean, uuid, uuid, timestamp with time zone)') is not null,
  'private.post_points exists with the expected signature'
);
select is(
  (select prosecdef from pg_proc where oid = 'private.post_points(uuid, integer, public.points_source_type, text, text, text, jsonb, uuid, boolean, uuid, uuid, timestamp with time zone)'::regprocedure),
  true,
  'post_points is SECURITY DEFINER'
);
select is(
  (select proconfig from pg_proc where oid = 'private.post_points(uuid, integer, public.points_source_type, text, text, text, jsonb, uuid, boolean, uuid, uuid, timestamp with time zone)'::regprocedure),
  array['search_path=""']::text[],
  'post_points has an empty search_path'
);
select ok(
  not has_function_privilege('anon', 'private.post_points(uuid, integer, public.points_source_type, text, text, text, jsonb, uuid, boolean, uuid, uuid, timestamp with time zone)', 'execute'),
  'anon cannot execute post_points'
);
select ok(
  not has_function_privilege('authenticated', 'private.post_points(uuid, integer, public.points_source_type, text, text, text, jsonb, uuid, boolean, uuid, uuid, timestamp with time zone)', 'execute'),
  'authenticated cannot execute post_points'
);
select ok(
  not has_function_privilege('service_role', 'private.post_points(uuid, integer, public.points_source_type, text, text, text, jsonb, uuid, boolean, uuid, uuid, timestamp with time zone)', 'execute'),
  'service_role cannot execute post_points directly'
);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '13000000-0000-4000-8000-000000000001', 'role', 'authenticated', 'app_role', 'customer')::text, true);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 1000,
       p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-13-self-award') $$,
  '42501', 'permission denied for schema private',
  'a member cannot award themselves points'
);
reset role;

set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 1000,
       p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-13-anon-award') $$,
  '42501', 'permission denied for schema private',
  'anon cannot post points'
);
reset role;

-- Tests 9-17: idempotency (AC1). M1 earns 100 at the counter.
create temp table t13_first on commit drop as
select * from private.post_points(
  p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 100, p_source_type => 'qr_counter',
  p_source_id => 'qr-13-1', p_idempotency_key => 'k-13-earn-1',
  p_location_id => '13000000-0000-4000-8000-000000000011');

select row_eq(
  $$ select balance, lifetime_earned, lifetime_redeemed from public.point_balances
     where user_id = '13000000-0000-4000-8000-000000000001' $$,
  row(100, 100, 0),
  'the first posting creates the balance row and applies the delta'
);
select isnt(
  (select last_activity_at from public.point_balances where user_id = '13000000-0000-4000-8000-000000000001'),
  null,
  'the first posting sets last_activity_at'
);
select is(
  (select id from private.post_points(
    p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 100, p_source_type => 'qr_counter',
    p_source_id => 'qr-13-1', p_idempotency_key => 'k-13-earn-1',
    p_location_id => '13000000-0000-4000-8000-000000000011')),
  (select id from t13_first),
  'a replay with the same key returns the original ledger row'
);
select is(
  (select balance from public.point_balances where user_id = '13000000-0000-4000-8000-000000000001'),
  100,
  'a replay does not change the balance'
);
select is(
  (select count(*)::integer from public.points_ledger where source_type = 'qr_counter' and idempotency_key = 'k-13-earn-1'),
  1,
  'a replay writes no second ledger row'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 150,
       p_source_type => 'qr_counter', p_source_id => 'qr-13-1', p_idempotency_key => 'k-13-earn-1',
       p_location_id => '13000000-0000-4000-8000-000000000011') $$,
  'SS009', 'IDEMPOTENCY_CONFLICT',
  'the same key with a different delta raises IDEMPOTENCY_CONFLICT'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000002', p_delta => 100,
       p_source_type => 'qr_counter', p_source_id => 'qr-13-1', p_idempotency_key => 'k-13-earn-1',
       p_location_id => '13000000-0000-4000-8000-000000000011') $$,
  'SS009', 'IDEMPOTENCY_CONFLICT',
  'the same key for another member raises IDEMPOTENCY_CONFLICT'
);
select lives_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 10,
       p_source_type => 'offer_bonus', p_source_id => 'offer-13-1', p_idempotency_key => 'k-13-earn-1') $$,
  'the same key under another source type is a new posting'
);
select is(
  (select balance from public.point_balances where user_id = '13000000-0000-4000-8000-000000000001'),
  110,
  'the posting under another source type applies its delta'
);

-- Tests 18-24: spending never goes below zero (AC3). M1 has 110.
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => -200,
       p_source_type => 'reward_redeem', p_source_id => 'redeem-13-1', p_idempotency_key => 'k-13-overspend') $$,
  'SS001', 'INSUFFICIENT_POINTS',
  'a spend beyond the balance raises INSUFFICIENT_POINTS'
);
select is(
  (select count(*)::integer from public.points_ledger where idempotency_key = 'k-13-overspend'),
  0,
  'a rejected spend writes no ledger row'
);
select is(
  (select balance from public.point_balances where user_id = '13000000-0000-4000-8000-000000000001'),
  110,
  'a rejected spend leaves the balance unchanged'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => -500,
       p_source_type => 'admin_adjust', p_source_id => null, p_idempotency_key => 'k-13-negative',
       p_actor => '13000000-0000-4000-8000-000000000003', p_allow_negative => true) $$,
  'SS013', 'NEGATIVE_BALANCE',
  'allow_negative raises NEGATIVE_BALANCE while negative balances are not allowed (Q-A2-04)'
);
select is(
  (select count(*)::integer from public.points_ledger where idempotency_key = 'k-13-negative'),
  0,
  'a rejected negative posting writes no ledger row'
);
create temp table t13_redeem on commit drop as
select * from private.post_points(
  p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => -110, p_source_type => 'reward_redeem',
  p_source_id => 'redeem-13-2', p_idempotency_key => 'k-13-redeem-all');
select row_eq(
  $$ select balance, lifetime_earned, lifetime_redeemed from public.point_balances
     where user_id = '13000000-0000-4000-8000-000000000001' $$,
  row(0, 110, 110),
  'spending exactly the balance leaves 0 and adds to lifetime_redeemed'
);
select is(
  (select settings_version_id from t13_redeem),
  null,
  'a spend row records no settings version'
);
select is(
  (select id from private.post_points(
    p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => -110, p_source_type => 'reward_redeem',
    p_source_id => 'redeem-13-2', p_idempotency_key => 'k-13-redeem-all')),
  (select id from t13_redeem),
  'a retried spend returns the original row even though the balance is now 0'
);

-- Tests 25-33: settings version and sign rules (AC5).
select is(
  (select settings_version_id from t13_first),
  (select id from public.current_loyalty_settings(now())),
  'an earn row records the settings version in effect'
);
select is(
  (select settings_version_id from private.post_points(
    p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 5, p_source_type => 'signup_bonus',
    p_source_id => null, p_idempotency_key => 'k-13-future', p_event_at => '2999-06-01')),
  '13000000-0000-4000-8000-000000000021'::uuid,
  'an earn row records the version in effect at p_event_at'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => -5,
       p_source_type => 'qr_counter', p_source_id => null, p_idempotency_key => 'k-13-sign-1',
       p_location_id => '13000000-0000-4000-8000-000000000011') $$,
  '22023', 'post_points: qr_counter requires a positive delta',
  'a negative earn is rejected'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 5,
       p_source_type => 'reward_redeem', p_source_id => null, p_idempotency_key => 'k-13-sign-2') $$,
  '22023', 'post_points: reward_redeem requires a negative delta',
  'a positive reward_redeem is rejected'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 5,
       p_source_type => 'expiry', p_source_id => null, p_idempotency_key => 'k-13-sign-3') $$,
  '22023', 'post_points: expiry requires a negative delta',
  'a positive expiry is rejected'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => -5,
       p_source_type => 'redemption_refund', p_source_id => null, p_idempotency_key => 'k-13-sign-4') $$,
  '22023', 'post_points: redemption_refund requires a positive delta',
  'a negative redemption_refund is rejected'
);
select lives_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 20,
       p_source_type => 'admin_adjust', p_source_id => null, p_idempotency_key => 'k-13-adjust-up',
       p_reason => 'Test goodwill', p_actor => '13000000-0000-4000-8000-000000000003') $$,
  'admin_adjust may add points'
);
select lives_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => -5,
       p_source_type => 'admin_adjust', p_source_id => null, p_idempotency_key => 'k-13-adjust-down',
       p_reason => 'Test correction', p_actor => '13000000-0000-4000-8000-000000000003') $$,
  'admin_adjust may remove points'
);
select is(
  (select created_by from public.points_ledger where source_type = 'admin_adjust' and idempotency_key = 'k-13-adjust-up'),
  '13000000-0000-4000-8000-000000000003'::uuid,
  'the staff actor is stored in created_by'
);

-- Tests 34-44: input validation.
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 0,
       p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-13-zero') $$,
  '22023', 'post_points: delta must be non-zero',
  'a zero delta is rejected'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 1000001,
       p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-13-huge') $$,
  '22023', 'post_points: delta is out of range',
  'a delta beyond the bound is rejected'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-0000000000ff', p_delta => 10,
       p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-13-nobody') $$,
  'P0002', 'post_points: user not found',
  'an unknown user is rejected'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 10,
       p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => '   ') $$,
  '22023', 'post_points: idempotency key is required',
  'a blank idempotency key is rejected'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 10,
       p_source_type => 'offer_bonus', p_source_id => null,
       p_idempotency_key => 'k-13000000-0000-4000-8000-000000000001') $$,
  '22023', 'post_points: key, source id, reason and metadata must not contain the user id',
  'a key that embeds the user id is rejected'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 10,
       p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-13-meta-pii',
       p_metadata => '{"member": "13000000-0000-4000-8000-000000000001"}') $$,
  '22023', 'post_points: key, source id, reason and metadata must not contain the user id',
  'metadata that embeds the user id is rejected'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 10,
       p_source_type => 'pos_purchase', p_source_id => 'pos-13-1', p_idempotency_key => 'k-13-noloc') $$,
  '22023', 'post_points: pos_purchase requires a location',
  'an in-store posting without a location is rejected'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => -10,
       p_source_type => 'reversal', p_source_id => null, p_idempotency_key => 'k-13-rev-none') $$,
  '22023', 'post_points: reversal_of is required for reversal and only for reversal',
  'a reversal without reversal_of is rejected'
);
select throws_ok(
  format($$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 10,
       p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-13-rev-wrong',
       p_reversal_of => %L) $$, (select id from t13_first)),
  '22023', 'post_points: reversal_of is required for reversal and only for reversal',
  'reversal_of on another source type is rejected'
);
select throws_ok(
  format($$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000002', p_delta => -100,
       p_source_type => 'reversal', p_source_id => null, p_idempotency_key => 'k-13-rev-other',
       p_reversal_of => %L, p_allow_negative => true) $$, (select id from t13_first)),
  'P0002', 'post_points: ledger entry to reverse not found',
  'a member cannot reverse another member''s entry'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 10,
       p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-13-bad-actor',
       p_actor => '13000000-0000-4000-8000-000000000002') $$,
  '42501', 'post_points: actor is not staff',
  'an actor without a staff role is rejected'
);
select throws_ok(
  $$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000001', p_delta => 10,
       p_source_type => 'admin_adjust', p_source_id => null, p_idempotency_key => 'k-13-no-actor') $$,
  '22023', 'post_points: admin_adjust requires an actor',
  'admin_adjust without an actor is rejected'
);

-- Tests 45-49: counters, expiry and reversals for M3.
create temp table t13_m3_earn on commit drop as
select * from private.post_points(
  p_user_id => '13000000-0000-4000-8000-000000000004', p_delta => 50, p_source_type => 'receipt',
  p_source_id => 'receipt-13-1', p_idempotency_key => 'k-13-m3-earn',
  p_location_id => '13000000-0000-4000-8000-000000000011');
select private.post_points(
  p_user_id => '13000000-0000-4000-8000-000000000004', p_delta => -30, p_source_type => 'reward_redeem',
  p_source_id => 'redeem-13-3', p_idempotency_key => 'k-13-m3-redeem');
select private.post_points(
  p_user_id => '13000000-0000-4000-8000-000000000004', p_delta => 40, p_source_type => 'redemption_refund',
  p_source_id => 'redeem-13-3', p_idempotency_key => 'k-13-m3-refund');

select row_eq(
  $$ select balance, lifetime_earned, lifetime_redeemed from public.point_balances
     where user_id = '13000000-0000-4000-8000-000000000004' $$,
  row(60, 50, 0),
  'a refund lowers lifetime_redeemed but never below 0'
);

-- now() is fixed inside the test transaction, so move last activity back to see expiry skip it.
update public.point_balances set last_activity_at = '2026-01-01T00:00:00Z'
 where user_id = '13000000-0000-4000-8000-000000000004';
select private.post_points(
  p_user_id => '13000000-0000-4000-8000-000000000004', p_delta => -10, p_source_type => 'expiry',
  p_source_id => null, p_idempotency_key => 'k-13-m3-expiry');
select is(
  (select last_activity_at from public.point_balances where user_id = '13000000-0000-4000-8000-000000000004'),
  '2026-01-01T00:00:00Z'::timestamptz,
  'an expiry posting does not move last_activity_at'
);

select lives_ok(
  format($$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000004', p_delta => -50,
       p_source_type => 'reversal', p_source_id => null, p_idempotency_key => 'k-13-m3-rev-1',
       p_reversal_of => %L) $$, (select id from t13_m3_earn)),
  'a member''s own entry can be reversed'
);
select is(
  (select balance from public.point_balances where user_id = '13000000-0000-4000-8000-000000000004'),
  0,
  'the reversal applies its delta'
);
select throws_ok(
  format($$ select private.post_points(p_user_id => '13000000-0000-4000-8000-000000000004', p_delta => 10,
       p_source_type => 'reversal', p_source_id => null, p_idempotency_key => 'k-13-m3-rev-2',
       p_reversal_of => %L) $$, (select id from t13_m3_earn)),
  '23505', 'duplicate key value violates unique constraint "points_ledger_reversal_of_key"',
  'an entry cannot be reversed twice'
);

-- Tests 52-53: final counters and the ledger invariant.
select row_eq(
  $$ select balance, lifetime_earned, lifetime_redeemed from public.point_balances
     where user_id = '13000000-0000-4000-8000-000000000001' $$,
  row(20, 115, 110),
  'admin_adjust changes only the balance; earns and spends move the lifetime counters'
);
select is_empty(
  $$ select b.user_id
     from public.point_balances b
     left join (select user_id, sum(delta) as total from public.points_ledger group by user_id) l
       on l.user_id = b.user_id
     where b.user_id::text like '13000000-%' and b.balance <> coalesce(l.total, 0) $$,
  'every balance equals the sum of its ledger deltas'
);

select * from finish();
rollback;
