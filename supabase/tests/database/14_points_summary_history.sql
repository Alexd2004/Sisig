-- pgTAP tests for the member points API (LOY-02): public.get_my_points_summary,
-- public.list_my_points_history and live balance updates (realtime publication).
-- Runs as postgres. Roles and JWT claims are switched with SET LOCAL inside the
-- transaction, which is rolled back at the end.

begin;
select plan(41);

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
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

-- Fixtures -----------------------------------------------------------------
-- Members stand in for the seed personas (DATA-12 has not added them yet):
-- Z has no points (no balance row), MID 75, EQ exactly 100 (a reward's cost), RICH 500
-- (above every reward), S is staff with 10, H has the history rows, O another member.
insert into auth.users (id, email) values
  ('14000000-0000-4000-8000-000000000001', 'summary-zero@example.test'),
  ('14000000-0000-4000-8000-000000000002', 'summary-mid@example.test'),
  ('14000000-0000-4000-8000-000000000003', 'summary-eq@example.test'),
  ('14000000-0000-4000-8000-000000000004', 'summary-rich@example.test'),
  ('14000000-0000-4000-8000-000000000005', 'summary-staff@example.test'),
  ('14000000-0000-4000-8000-000000000006', 'history-other@example.test'),
  ('14000000-0000-4000-8000-000000000007', 'history-member@example.test');

update public.user_roles set role = 'staff' where user_id = '14000000-0000-4000-8000-000000000005';

insert into public.locations (id, name, address, latitude, longitude) values
  ('14000000-0000-4000-8000-000000000011', 'Test store 14', 'Test address, Edmonton, AB', 53.5, -113.5);

-- Only this file's rewards are live: hide any reward that already exists.
update public.rewards set archived_at = now() where archived_at is null;

-- Three live rewards (A 50, B 100, C 200) and one hidden reward per hiding rule, each
-- cheaper than A so a missing filter would change the answers.
insert into public.rewards (id, name, point_cost, is_active, starts_at, ends_at, archived_at, stock, sort_order) values
  ('14000000-0000-4000-8000-000000000021', 'Test reward 14 A', 50, true, null, null, null, null, 10),
  ('14000000-0000-4000-8000-000000000022', 'Test reward 14 B', 100, true, null, null, null, 5, 20),
  ('14000000-0000-4000-8000-000000000023', 'Test reward 14 C', 200, true, null, null, null, null, 30),
  ('14000000-0000-4000-8000-000000000024', 'Test reward 14 inactive', 30, false, null, null, null, null, 0),
  ('14000000-0000-4000-8000-000000000025', 'Test reward 14 archived', 40, true, null, null, now(), null, 0),
  ('14000000-0000-4000-8000-000000000026', 'Test reward 14 out of stock', 45, true, null, null, null, 0, 0),
  ('14000000-0000-4000-8000-000000000027', 'Test reward 14 not started', 20, true, now() + interval '1 day', null, null, null, 0),
  ('14000000-0000-4000-8000-000000000028', 'Test reward 14 ended', 25, true, null, now() - interval '1 day', null, null, 0);

select private.post_points(p_user_id => '14000000-0000-4000-8000-000000000002', p_delta => 75,
  p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-14-mid');
select private.post_points(p_user_id => '14000000-0000-4000-8000-000000000003', p_delta => 100,
  p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-14-eq');
select private.post_points(p_user_id => '14000000-0000-4000-8000-000000000004', p_delta => 500,
  p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-14-rich');
select private.post_points(p_user_id => '14000000-0000-4000-8000-000000000005', p_delta => 10,
  p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-14-staff');
select private.post_points(p_user_id => '14000000-0000-4000-8000-000000000006', p_delta => 10,
  p_source_type => 'offer_bonus', p_source_id => null, p_idempotency_key => 'k-14-other');

-- H's history: 22 bonus rows in pairs that share a created_at (ties are broken by id),
-- then a counter purchase, a redemption of the archived reward, and a reversal of the
-- purchase. 25 rows in all. Inserted directly: only the read path is under test here.
insert into public.points_ledger (id, user_id, delta, source_type, idempotency_key, created_at)
select
  format('14000000-0000-4000-8000-%s', lpad((1000 + i)::text, 12, '0'))::uuid,
  '14000000-0000-4000-8000-000000000007', 1, 'offer_bonus', 'k-14-h-' || i,
  '2026-06-01T00:00:00Z'::timestamptz + (i / 2) * interval '1 minute'
from generate_series(1, 22) as i;

insert into public.points_ledger (id, user_id, location_id, delta, source_type, idempotency_key, created_at) values
  ('14000000-0000-4000-8000-000000002023', '14000000-0000-4000-8000-000000000007',
   '14000000-0000-4000-8000-000000000011', 5, 'pos_purchase', 'k-14-h-pos', '2026-06-01T00:30:00Z');
insert into public.points_ledger (id, user_id, delta, source_type, idempotency_key, created_at) values
  ('14000000-0000-4000-8000-000000002024', '14000000-0000-4000-8000-000000000007',
   -1, 'reward_redeem', 'k-14-h-redeem', '2026-06-01T00:31:00Z');
insert into public.points_ledger (id, user_id, delta, source_type, idempotency_key, reversal_of, created_at) values
  ('14000000-0000-4000-8000-000000002025', '14000000-0000-4000-8000-000000000007',
   -5, 'reversal', 'k-14-h-rev', '14000000-0000-4000-8000-000000002023', '2026-06-01T00:32:00Z');

insert into public.reward_redemptions
  (id, user_id, reward_id, points_spent, ledger_entry_id, code, expires_at, channel, idempotency_key)
values
  ('14000000-0000-4000-8000-000000000031', '14000000-0000-4000-8000-000000000007',
   '14000000-0000-4000-8000-000000000025', 1, '14000000-0000-4000-8000-000000002024',
   'CODE-14-H', now() + interval '15 minutes', 'counter', 'k-14-h-redemption');

-- Pages fetched as H, kept for comparison. pos is the row's position in the page.
create temp table t14_pages (page integer, pos bigint, id uuid, created_at timestamptz) on commit drop;
grant select, insert on t14_pages to authenticated;

-- Tests 1-13: structure and access ------------------------------------------
select ok(to_regprocedure('public.get_my_points_summary()') is not null, 'get_my_points_summary exists');
select ok(
  to_regprocedure('public.list_my_points_history(timestamp with time zone, uuid, integer)') is not null,
  'list_my_points_history exists'
);
select is(
  (select prosecdef from pg_proc where oid = 'public.get_my_points_summary()'::regprocedure),
  false,
  'get_my_points_summary runs as the caller (SECURITY INVOKER)'
);
select is(
  (select prosecdef from pg_proc where oid = 'public.list_my_points_history(timestamp with time zone, uuid, integer)'::regprocedure),
  true,
  'list_my_points_history is SECURITY DEFINER'
);
select is(
  (select proconfig from pg_proc where oid = 'public.get_my_points_summary()'::regprocedure),
  array['search_path=""']::text[],
  'get_my_points_summary has an empty search_path'
);
select is(
  (select proconfig from pg_proc where oid = 'public.list_my_points_history(timestamp with time zone, uuid, integer)'::regprocedure),
  array['search_path=""']::text[],
  'list_my_points_history has an empty search_path'
);
select ok(has_function_privilege('authenticated', 'public.get_my_points_summary()', 'execute'),
  'authenticated can execute get_my_points_summary');
select ok(not has_function_privilege('anon', 'public.get_my_points_summary()', 'execute'),
  'anon cannot execute get_my_points_summary');
select ok(has_function_privilege('authenticated', 'public.list_my_points_history(timestamp with time zone, uuid, integer)', 'execute'),
  'authenticated can execute list_my_points_history');
select ok(not has_function_privilege('anon', 'public.list_my_points_history(timestamp with time zone, uuid, integer)', 'execute'),
  'anon cannot execute list_my_points_history');

set local role anon;
select pg_temp.act_anon();
select throws_ok(
  $$ select * from public.get_my_points_summary() $$,
  '42501', 'permission denied for function get_my_points_summary',
  'anon gets no points summary'
);
select throws_ok(
  $$ select * from public.list_my_points_history() $$,
  '42501', 'permission denied for function list_my_points_history',
  'anon gets no points history'
);
reset role;

set local role authenticated;
select pg_temp.act_anon();
select throws_ok(
  $$ select * from public.get_my_points_summary() $$,
  '42501', 'Not authenticated',
  'a token without a subject gets no summary'
);
reset role;

-- Tests 14-23: summary for each persona (AC1) ---------------------------------
set local role authenticated;
select pg_temp.act_as('14000000-0000-4000-8000-000000000001', 'customer');
select row_eq(
  $$ select balance, lifetime_earned, next_reward_name, next_reward_point_cost, points_to_next_reward, eligible_rewards_count
     from public.get_my_points_summary() $$,
  row(0, 0, 'Test reward 14 A'::text, 50, 50, 0),
  'zero points: balance 0 and 50 points to the cheapest live reward (hidden rewards ignored)'
);
select is((select count(*)::integer from public.get_my_points_summary()), 1, 'the summary is always one row');

select pg_temp.act_as('14000000-0000-4000-8000-000000000002', 'customer');
select row_eq(
  $$ select balance, next_reward_name, points_to_next_reward, eligible_rewards_count from public.get_my_points_summary() $$,
  row(75, 'Test reward 14 B'::text, 25, 1),
  '75 points: 25 points to the next reward and one reward in reach'
);

select pg_temp.act_as('14000000-0000-4000-8000-000000000003', 'customer');
select row_eq(
  $$ select balance, next_reward_name, points_to_next_reward, eligible_rewards_count from public.get_my_points_summary() $$,
  row(100, 'Test reward 14 C'::text, 100, 2),
  'a balance equal to a reward''s cost makes it eligible, not next'
);

select pg_temp.act_as('14000000-0000-4000-8000-000000000004', 'customer');
select is((select next_reward_id from public.get_my_points_summary()), null,
  'a balance above every reward has no next reward');
select is((select eligible_rewards_count from public.get_my_points_summary()), 3,
  'a balance above every reward counts every live reward');

select pg_temp.act_as('14000000-0000-4000-8000-000000000002', 'customer');
select is((select points_expiring from public.get_my_points_summary()), null,
  'no points expire while the expiry policy is none');
reset role;

-- A settings version in effect from now with a 12-month inactivity expiry.
insert into public.loyalty_settings
  (effective_from, label, points_per_dollar, purchase_age_limit_days, redemption_code_ttl_minutes,
   expiry_policy, inactivity_months)
values (now(), 'Test 14 inactivity version', 1, 14, 15, 'inactivity', 12);

set local role authenticated;
select pg_temp.act_as('14000000-0000-4000-8000-000000000002', 'customer');
select is((select points_expiring from public.get_my_points_summary()), 75,
  'under an inactivity policy the whole balance is shown as expiring');
select is(
  (select points_expiring_at from public.get_my_points_summary()),
  (select last_activity_at + interval '12 months' from public.point_balances
    where user_id = '14000000-0000-4000-8000-000000000002'),
  'points expire inactivity_months after the last activity'
);

select pg_temp.act_as('14000000-0000-4000-8000-000000000005', 'staff');
select is((select balance from public.get_my_points_summary()), 10, 'staff get their own summary only (AC3)');

-- Tests 24-33: history pagination (AC2) -------------------------------------
select pg_temp.act_as('14000000-0000-4000-8000-000000000007', 'customer');
insert into t14_pages
select 1, h.pos, h.id, h.created_at
from public.list_my_points_history(null, null, 20) with ordinality as h(
  id, created_at, delta, source_type, label_key, location_id, location_name, reward_id,
  reward_name, redemption_id, reversal_of, reversed_by, pos);
reset role;

-- A new entry arrives between page fetches.
insert into public.points_ledger (id, user_id, delta, source_type, idempotency_key, created_at) values
  ('14000000-0000-4000-8000-000000002099', '14000000-0000-4000-8000-000000000007',
   3, 'offer_bonus', 'k-14-h-new', '2026-07-01T00:00:00Z');

set local role authenticated;
select pg_temp.act_as('14000000-0000-4000-8000-000000000007', 'customer');
insert into t14_pages
select 2, h.pos, h.id, h.created_at
from public.list_my_points_history(
  (select created_at from t14_pages where page = 1 order by pos desc limit 1),
  (select id from t14_pages where page = 1 order by pos desc limit 1),
  20) with ordinality as h(
  id, created_at, delta, source_type, label_key, location_id, location_name, reward_id,
  reward_name, redemption_id, reversal_of, reversed_by, pos);

select is((select count(*)::integer from t14_pages where page = 1), 20, 'page 1 has 20 rows');
select is_empty(
  $$ select a.id from t14_pages a join t14_pages b on b.page = a.page and b.pos = a.pos + 1
     where (b.created_at, b.id) >= (a.created_at, a.id) $$,
  'pages are in strict (created_at desc, id desc) order, ties included'
);
select is((select id from t14_pages where page = 1 and pos = 1), '14000000-0000-4000-8000-000000002025'::uuid,
  'page 1 starts with the newest entry');
select is((select count(*)::integer from t14_pages where page = 2), 5,
  'page 2 has the remaining 5 rows although a new entry arrived');
select is_empty(
  $$ select id from t14_pages where page = 1 intersect select id from t14_pages where page = 2 $$,
  'no entry appears on both pages'
);
select set_eq(
  $$ select id from t14_pages $$,
  $$ select id from public.points_ledger
     where user_id = '14000000-0000-4000-8000-000000000007' and id <> '14000000-0000-4000-8000-000000002099' $$,
  'the two pages cover every earlier entry exactly once'
);
select is((select count(*)::integer from public.list_my_points_history()), 20, 'the default page size is 20');
select throws_ok(
  $$ select * from public.list_my_points_history(null, null, 0) $$,
  '22023', 'list_my_points_history: limit must be between 1 and 50',
  'a limit below 1 is rejected'
);
select throws_ok(
  $$ select * from public.list_my_points_history(null, null, 51) $$,
  '22023', 'list_my_points_history: limit must be between 1 and 50',
  'a limit above 50 is rejected'
);
select throws_ok(
  $$ select * from public.list_my_points_history('2026-06-01T00:00:00Z', null, 20) $$,
  '22023', 'list_my_points_history: cursor needs both created_at and id',
  'a cursor with only one part is rejected'
);

-- Tests 34-35: customers only receive their own data (AC3) -------------------
select set_eq(
  $$ select id from public.list_my_points_history(null, null, 50) $$,
  $$ select id from public.points_ledger $$,
  'a member''s history holds exactly the ledger rows RLS lets them see (their own)'
);
select pg_temp.act_as('14000000-0000-4000-8000-000000000005', 'staff');
select set_eq(
  $$ select id from public.list_my_points_history(null, null, 50) $$,
  $$ select id from public.points_ledger where user_id = '14000000-0000-4000-8000-000000000005' $$,
  'staff get only their own history, although they may read every ledger row'
);

-- Tests 36-40: row content ---------------------------------------------------
select pg_temp.act_as('14000000-0000-4000-8000-000000000007', 'customer');
create temp table t14_h on commit drop as
select * from public.list_my_points_history(null, null, 50);

select is((select label_key from t14_h where id = '14000000-0000-4000-8000-000000002023'),
  'points.history.pos_purchase', 'each row has a stable label key');
select is((select location_name from t14_h where id = '14000000-0000-4000-8000-000000002023'),
  'Test store 14', 'an in-store row names its store');
select row_eq(
  $$ select reward_id, reward_name, redemption_id from t14_h where id = '14000000-0000-4000-8000-000000002024' $$,
  row('14000000-0000-4000-8000-000000000025'::uuid, 'Test reward 14 archived'::text,
      '14000000-0000-4000-8000-000000000031'::uuid),
  'a redemption row names its reward, even after the reward is archived'
);
select is((select reversed_by from t14_h where id = '14000000-0000-4000-8000-000000002023'),
  '14000000-0000-4000-8000-000000002025'::uuid, 'a reversed entry links to its reversal');
select is((select reversal_of from t14_h where id = '14000000-0000-4000-8000-000000002025'),
  '14000000-0000-4000-8000-000000002023'::uuid, 'a reversal links to the entry it reverses');
reset role;

-- Test 41: live balance updates ----------------------------------------------
select ok(
  exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'point_balances'
  ),
  'point_balances is published to Supabase Realtime'
);

select * from finish();
rollback;
