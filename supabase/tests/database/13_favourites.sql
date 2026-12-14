-- pgTAP tests for DATA-09 favourites: the public.favourites table and public.list_favourites().
-- AC3: a repeated add is idempotent and archived items are not returned.
-- AC4: members read, add and remove only their own favourites.
-- Fixtures use the 13100000- prefix. Runs as postgres; everything is rolled back at the end.

begin;
select plan(32);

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

-- Fixtures ----------------------------------------------------------------
-- Members A and B, and a staff user. Category C1 is visible, C2 is hidden.
-- Items: I1, I2, I3 listed; I5 sold out; I6 archived; I7 in the hidden category.
insert into auth.users (id, email) values
  ('13100000-0000-4000-8000-000000000001', 'fav-a@example.test'),
  ('13100000-0000-4000-8000-000000000002', 'fav-b@example.test'),
  ('13100000-0000-4000-8000-000000000003', 'fav-staff@example.test');

insert into public.menu_categories (id, name, is_visible) values
  ('13100000-0000-4000-8000-000000000101', 'Test 13 visible', true),
  ('13100000-0000-4000-8000-000000000102', 'Test 13 hidden', false);

insert into public.menu_items (id, category_id, name, price_cents, is_available, archived_at) values
  ('13100000-0000-4000-8000-000000000201', '13100000-0000-4000-8000-000000000101', 'Test 13 I1', 100, true, null),
  ('13100000-0000-4000-8000-000000000202', '13100000-0000-4000-8000-000000000101', 'Test 13 I2', 100, true, null),
  ('13100000-0000-4000-8000-000000000203', '13100000-0000-4000-8000-000000000101', 'Test 13 I3', 100, true, null),
  ('13100000-0000-4000-8000-000000000205', '13100000-0000-4000-8000-000000000101', 'Test 13 I5', 100, false, null),
  ('13100000-0000-4000-8000-000000000206', '13100000-0000-4000-8000-000000000101', 'Test 13 I6', 100, true, now()),
  ('13100000-0000-4000-8000-000000000207', '13100000-0000-4000-8000-000000000102', 'Test 13 I7', 100, true, null);

insert into public.favourites (user_id, menu_item_id, created_at) values
  ('13100000-0000-4000-8000-000000000001', '13100000-0000-4000-8000-000000000201', '2020-01-01'),
  ('13100000-0000-4000-8000-000000000001', '13100000-0000-4000-8000-000000000203', '2020-01-02'),
  ('13100000-0000-4000-8000-000000000001', '13100000-0000-4000-8000-000000000205', '2020-01-03'),
  ('13100000-0000-4000-8000-000000000001', '13100000-0000-4000-8000-000000000207', '2020-01-04'),
  ('13100000-0000-4000-8000-000000000002', '13100000-0000-4000-8000-000000000202', '2020-01-01'),
  ('13100000-0000-4000-8000-000000000003', '13100000-0000-4000-8000-000000000206', '2020-01-01');

-- I3 is archived after it was favourited.
update public.menu_items set archived_at = now() where id = '13100000-0000-4000-8000-000000000203';

-- Tests 1-12: structure, RLS, policies and grants.
select columns_are('public', 'favourites', array['user_id', 'menu_item_id', 'created_at'],
  'favourites has the expected columns');
select col_is_pk('public', 'favourites', array['user_id', 'menu_item_id'],
  '(user_id, menu_item_id) is the primary key');
select fk_ok('public', 'favourites', 'user_id', 'public', 'profiles', 'id',
  'favourites.user_id references profiles.id');
select fk_ok('public', 'favourites', 'menu_item_id', 'public', 'menu_items', 'id',
  'favourites.menu_item_id references menu_items.id');
select has_index('public', 'favourites', 'idx_favourites_menu_item_id', 'menu_item_id is indexed');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.favourites'::regclass),
  'RLS is enabled on favourites'
);
select policies_are(
  'public', 'favourites',
  array['Members can view their own favourites', 'Members can add their own favourites',
        'Members can remove their own favourites'],
  'favourites has the own-row policies only'
);
select table_privs_are('public', 'favourites', 'anon', array[]::name[], 'anon has no access to favourites');
select table_privs_are('public', 'favourites', 'authenticated', array['SELECT', 'INSERT', 'DELETE']::name[],
  'authenticated can SELECT, INSERT and DELETE favourites (no UPDATE)');
select table_privs_are('public', 'favourites', 'service_role', array['SELECT']::name[],
  'service_role can only SELECT favourites');
select ok(
  (select not prosecdef and proconfig = array['search_path=""']
     from pg_proc where oid = 'public.list_favourites()'::regprocedure),
  'list_favourites runs as the caller with an empty search_path'
);
select ok(
  not has_function_privilege('anon', 'public.list_favourites()', 'execute')
  and has_function_privilege('authenticated', 'public.list_favourites()', 'execute'),
  'members may call list_favourites, anon may not'
);

-- Tests 13-15: anon.
select pg_temp.act_anon();
set local role anon;

select throws_ok($$select * from public.favourites$$, '42501', 'permission denied for table favourites',
  'anon cannot read favourites');
select throws_ok(
  $$insert into public.favourites (user_id, menu_item_id)
    values ('13100000-0000-4000-8000-000000000001', '13100000-0000-4000-8000-000000000202')$$,
  '42501', 'permission denied for table favourites',
  'anon cannot add favourites'
);
select throws_ok($$select * from public.list_favourites()$$, '42501', 'permission denied for function list_favourites',
  'anon cannot call list_favourites');

-- Tests 16-25: member A (AC3, AC4).
reset role;
select pg_temp.act_as('13100000-0000-4000-8000-000000000001', 'customer');
set local role authenticated;

select set_eq(
  $$select user_id, menu_item_id from public.favourites$$,
  $$values ('13100000-0000-4000-8000-000000000001'::uuid, '13100000-0000-4000-8000-000000000201'::uuid),
           ('13100000-0000-4000-8000-000000000001'::uuid, '13100000-0000-4000-8000-000000000203'::uuid),
           ('13100000-0000-4000-8000-000000000001'::uuid, '13100000-0000-4000-8000-000000000205'::uuid),
           ('13100000-0000-4000-8000-000000000001'::uuid, '13100000-0000-4000-8000-000000000207'::uuid)$$,
  'a member sees only their own favourites'
);
select lives_ok(
  $$insert into public.favourites (menu_item_id) values ('13100000-0000-4000-8000-000000000202')$$,
  'a member can favourite an item (user_id defaults to auth.uid())'
);
select lives_ok(
  $$insert into public.favourites (menu_item_id) values ('13100000-0000-4000-8000-000000000202')
    on conflict do nothing$$,
  'favouriting the same item again with on conflict do nothing raises no error'
);
select is(
  (select count(*)::int from public.favourites where menu_item_id = '13100000-0000-4000-8000-000000000202'),
  1,
  'the repeated favourite leaves one row'
);
select throws_ok(
  $$insert into public.favourites (menu_item_id) values ('13100000-0000-4000-8000-000000000202')$$,
  '23505', 'duplicate key value violates unique constraint "favourites_pkey"',
  'a plain duplicate insert hits the primary key'
);
select throws_ok(
  $$insert into public.favourites (user_id, menu_item_id)
    values ('13100000-0000-4000-8000-000000000002', '13100000-0000-4000-8000-000000000201')$$,
  '42501', 'new row violates row-level security policy for table "favourites"',
  'a member cannot add a favourite for another member'
);
select results_eq(
  $$select menu_item_id from public.list_favourites()$$,
  $$values ('13100000-0000-4000-8000-000000000202'::uuid),
           ('13100000-0000-4000-8000-000000000205'::uuid),
           ('13100000-0000-4000-8000-000000000201'::uuid)$$,
  'list_favourites returns newest first, keeps sold-out items, drops archived items and hidden categories'
);
select throws_ok(
  $$update public.favourites set created_at = now()$$,
  '42501', 'permission denied for table favourites',
  'favourites cannot be updated'
);
select lives_ok(
  $$delete from public.favourites where user_id = '13100000-0000-4000-8000-000000000002'$$,
  'deleting another member''s favourites runs (RLS filters it to no rows)'
);
select lives_ok(
  $$delete from public.favourites where menu_item_id = '13100000-0000-4000-8000-000000000201'$$,
  'a member can remove their own favourite'
);

-- Tests 26-27: as postgres, check the deletes; un-archive I3 and check it comes back.
reset role;
select ok(
  exists (select 1 from public.favourites where user_id = '13100000-0000-4000-8000-000000000002')
  and not exists (select 1 from public.favourites
                   where user_id = '13100000-0000-4000-8000-000000000001'
                     and menu_item_id = '13100000-0000-4000-8000-000000000201'),
  'member B''s favourite survived and member A''s removed favourite is gone'
);
update public.menu_items set archived_at = null where id = '13100000-0000-4000-8000-000000000203';
select pg_temp.act_as('13100000-0000-4000-8000-000000000001', 'customer');
set local role authenticated;
select results_eq(
  $$select menu_item_id from public.list_favourites()$$,
  $$values ('13100000-0000-4000-8000-000000000202'::uuid),
           ('13100000-0000-4000-8000-000000000205'::uuid),
           ('13100000-0000-4000-8000-000000000203'::uuid)$$,
  'an un-archived item comes back in list_favourites'
);

-- Test 28: member B.
reset role;
select pg_temp.act_as('13100000-0000-4000-8000-000000000002', 'customer');
set local role authenticated;
select results_eq(
  $$select menu_item_id from public.list_favourites()$$,
  $$values ('13100000-0000-4000-8000-000000000202'::uuid)$$,
  'member B lists only their own favourite'
);

-- Tests 29-30: staff get no access to members' favourites, and their own list drops archived
-- items even though staff can see archived menu items.
reset role;
select pg_temp.act_as('13100000-0000-4000-8000-000000000003', 'staff');
set local role authenticated;
select is(
  (select count(*)::int from public.favourites where user_id <> '13100000-0000-4000-8000-000000000003'),
  0,
  'staff cannot read other members'' favourites'
);
select is(
  (select count(*)::int from public.list_favourites()),
  0,
  'list_favourites drops archived items for staff too'
);

-- Tests 31-32: deleting a member deletes their favourites.
reset role;
select lives_ok(
  $$delete from auth.users where id = '13100000-0000-4000-8000-000000000001'$$,
  'a member can be deleted'
);
select is(
  (select count(*)::int from public.favourites where user_id = '13100000-0000-4000-8000-000000000001'),
  0,
  'the member''s favourites are deleted with them'
);

select * from finish();
rollback;
