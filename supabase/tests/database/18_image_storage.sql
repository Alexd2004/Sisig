-- pgTAP tests for the DATA-11 public image buckets, their storage.objects policies and
-- public.orphaned_storage_objects().
--
-- storage-api enforces the size and MIME limits from the bucket row, so AC2 is covered here
-- by asserting the bucket configuration (the live rejection is checked by hand, see
-- docs/SUPABASE.md). Policies are exercised by writing storage.objects rows directly as each
-- role, which is what storage-api does on behalf of the caller. Writes that RLS filters to
-- zero rows (UPDATE and DELETE by non-admins) raise no error, so a check as postgres
-- afterwards proves that nothing changed.
--
-- storage.protect_delete blocks SQL deletes on storage.objects unless
-- storage.allow_delete_query is 'true'; the setting is turned on for this transaction so the
-- delete policies can be tested (harmless on storage versions without that trigger).
--
-- Fixture ids start with 18000000-; hashes are repeated hex digits. Runs as postgres;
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

select set_config('storage.allow_delete_query', 'true', true);

-- Fixtures (as postgres) ------------------------------------------------------

-- A private bucket, to prove the admin policies do not reach other buckets.
insert into storage.buckets (id, name, public) values ('zz-test-18-private', 'zz-test-18-private', false);

-- One existing object that non-admins try to change.
insert into storage.objects (bucket_id, name, metadata) values
  ('menu-images', 'items/18000000-0000-4000-8000-000000000001/' || repeat('1', 64) || '.webp',
   '{"size": 1000, "mimetype": "image/webp"}');

-- Tests 1-9: bucket configuration and policies --------------------------------

select results_eq(
  $$ select id, public, file_size_limit, allowed_mime_types::text[]
       from storage.buckets where id in ('menu-images', 'content-images') order by id $$,
  $$ values ('content-images'::text, true, 2097152::bigint, array['image/jpeg', 'image/png', 'image/webp']::text[]),
            ('menu-images'::text, true, 2097152::bigint, array['image/jpeg', 'image/png', 'image/webp']::text[]) $$,
  'both image buckets are public, limited to 2 MB and to jpeg, png and webp'
);

select policy_cmd_is('storage', 'objects', 'Public images: admins can view', 'select', 'view policy is SELECT');
select policy_cmd_is('storage', 'objects', 'Public images: admins can upload', 'insert', 'upload policy is INSERT');
select policy_cmd_is('storage', 'objects', 'Public images: admins can update', 'update', 'update policy is UPDATE');
select policy_cmd_is('storage', 'objects', 'Public images: admins can delete', 'delete', 'delete policy is DELETE');
select policy_roles_are('storage', 'objects', 'Public images: admins can view', array['authenticated'], 'view policy applies to authenticated only');
select policy_roles_are('storage', 'objects', 'Public images: admins can upload', array['authenticated'], 'upload policy applies to authenticated only');
select policy_roles_are('storage', 'objects', 'Public images: admins can update', array['authenticated'], 'update policy applies to authenticated only');
select policy_roles_are('storage', 'objects', 'Public images: admins can delete', array['authenticated'], 'delete policy applies to authenticated only');

-- Tests 10-12: anon cannot write or list -------------------------------------------

select pg_temp.act_anon();
set local role anon;

select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('menu-images', 'items/18000000-0000-4000-8000-000000000002/' || repeat('2', 64) || '.webp') $$,
  '42501', 'new row violates row-level security policy for table "objects"',
  'anon cannot upload to menu-images'
);
select is(
  (select count(*)::int from storage.objects where bucket_id in ('menu-images', 'content-images')),
  0, 'anon cannot list public image objects (reads go through the public URL)'
);
update storage.objects set metadata = '{"size": 1}'
  where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%';
delete from storage.objects
  where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%';

reset role;
select is(
  (select metadata ->> 'size' from storage.objects
    where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%'),
  '1000', 'an anon UPDATE changes nothing and an anon DELETE removes nothing'
);

-- Tests 13-16: a customer cannot write --------------------------------------------

select pg_temp.act_as('18000000-0000-4000-8000-0000000000c1', 'customer');
set local role authenticated;

select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('content-images', 'banners/18000000-0000-4000-8000-000000000002/' || repeat('2', 64) || '.webp') $$,
  '42501', 'new row violates row-level security policy for table "objects"',
  'a customer cannot upload to content-images'
);
update storage.objects set metadata = '{"size": 1}'
  where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%';
delete from storage.objects
  where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%';
select is(
  (select count(*)::int from storage.objects where bucket_id in ('menu-images', 'content-images')),
  0, 'a customer cannot list public image objects'
);

reset role;
select is(
  (select metadata ->> 'size' from storage.objects
    where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%'),
  '1000', 'a customer UPDATE changes nothing'
);
select is(
  (select count(*)::int from storage.objects
    where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%'),
  1, 'a customer DELETE removes nothing'
);

-- Tests 17-19: staff cannot write ---------------------------------------------------

select pg_temp.act_as('18000000-0000-4000-8000-0000000000c2', 'staff');
set local role authenticated;

select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('menu-images', 'items/18000000-0000-4000-8000-000000000002/' || repeat('2', 64) || '.webp') $$,
  '42501', 'new row violates row-level security policy for table "objects"',
  'staff cannot upload to menu-images'
);
update storage.objects set metadata = '{"size": 1}'
  where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%';
delete from storage.objects
  where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%';

reset role;
select is(
  (select metadata ->> 'size' from storage.objects
    where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%'),
  '1000', 'a staff UPDATE changes nothing'
);
select is(
  (select count(*)::int from storage.objects
    where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%'),
  1, 'a staff DELETE removes nothing'
);

-- Tests 20-32: an admin can upload, replace and delete within the path convention ---------

select pg_temp.act_as('18000000-0000-4000-8000-0000000000c3', 'admin');
set local role authenticated;

select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('menu-images', 'items/18000000-0000-4000-8000-000000000003/' || repeat('3', 64) || '.webp') $$,
  'an admin can upload an item image'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('menu-images', 'items/18000000-0000-4000-8000-000000000003/' || repeat('3', 64) || '.thumb.webp') $$,
  'an admin can upload its thumbnail'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('menu-images', 'categories/18000000-0000-4000-8000-000000000003/' || repeat('3', 64) || '.jpg') $$,
  'an admin can upload a category image'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('content-images', 'pages/about-us/' || repeat('3', 64) || '.png') $$,
  'an admin can upload a page image under a slug'
);
select is(
  (select count(*)::int from storage.objects
    where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%'),
  1, 'an admin can list public image objects'
);
select results_eq(
  $$ update storage.objects set metadata = '{"size": 2000}'
       where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%'
     returning metadata ->> 'size' $$,
  $$ values ('2000') $$,
  'an admin can update (replace) an object'
);
select results_eq(
  $$ delete from storage.objects
       where bucket_id = 'menu-images' and name like 'items/18000000-0000-4000-8000-000000000001/%'
     returning bucket_id $$,
  $$ values ('menu-images'::text) $$,
  'an admin can delete an object'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('menu-images', 'rewards/18000000-0000-4000-8000-000000000003/' || repeat('4', 64) || '.webp') $$,
  '42501', 'new row violates row-level security policy for table "objects"',
  'menu-images does not accept the rewards folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('content-images', 'items/18000000-0000-4000-8000-000000000003/' || repeat('4', 64) || '.webp') $$,
  '42501', 'new row violates row-level security policy for table "objects"',
  'content-images does not accept the items folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('menu-images', 'items/18000000-0000-4000-8000-000000000003/photo.webp') $$,
  '42501', 'new row violates row-level security policy for table "objects"',
  'a name that is not a content hash is refused'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('menu-images', 'items/18000000-0000-4000-8000-000000000003/' || repeat('4', 64) || '.gif') $$,
  '42501', 'new row violates row-level security policy for table "objects"',
  'an extension outside webp, jpg and png is refused'
);
select throws_ok(
  $$ update storage.objects set name = 'stray.webp'
       where bucket_id = 'menu-images' and name like 'categories/18000000-0000-4000-8000-000000000003/%' $$,
  '42501', 'new row violates row-level security policy for table "objects"',
  'an admin cannot rename an object outside the path convention'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('zz-test-18-private', 'items/18000000-0000-4000-8000-000000000003/' || repeat('4', 64) || '.webp') $$,
  '42501', 'new row violates row-level security policy for table "objects"',
  'the admin policies do not reach other buckets'
);

-- Tests 33-35: an owner can upload, replace and delete ---------------------------------

reset role;
select pg_temp.act_as('18000000-0000-4000-8000-0000000000c4', 'owner');
set local role authenticated;

select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values
       ('content-images', 'rewards/18000000-0000-4000-8000-000000000005/' || repeat('5', 64) || '.webp') $$,
  'an owner can upload a reward image'
);
select results_eq(
  $$ update storage.objects set metadata = '{"size": 3000}'
       where bucket_id = 'content-images' and name like 'rewards/18000000-0000-4000-8000-000000000005/%'
     returning metadata ->> 'size' $$,
  $$ values ('3000') $$,
  'an owner can update (replace) an object'
);
select results_eq(
  $$ delete from storage.objects
       where bucket_id = 'content-images' and name like 'rewards/18000000-0000-4000-8000-000000000005/%'
     returning name $$,
  $$ values ('rewards/18000000-0000-4000-8000-000000000005/' || repeat('5', 64) || '.webp') $$,
  'an owner can delete an object'
);

-- Tests 36-40: orphaned_storage_objects() access --------------------------------------

reset role;

select ok(
  not has_function_privilege('anon', 'public.orphaned_storage_objects(interval)', 'execute'),
  'anon cannot execute orphaned_storage_objects'
);
select ok(
  not has_function_privilege('authenticated', 'public.orphaned_storage_objects(interval)', 'execute'),
  'authenticated cannot execute orphaned_storage_objects'
);
select ok(
  has_function_privilege('service_role', 'public.orphaned_storage_objects(interval)', 'execute'),
  'service_role can execute orphaned_storage_objects'
);
select is(
  (select prosecdef from pg_proc where oid = 'public.orphaned_storage_objects(interval)'::regprocedure),
  true, 'orphaned_storage_objects is security definer'
);

select pg_temp.act_as('18000000-0000-4000-8000-0000000000c3', 'admin');
set local role authenticated;
select throws_ok(
  $$ select * from public.orphaned_storage_objects() $$,
  '42501', 'permission denied for function orphaned_storage_objects',
  'even an admin cannot call orphaned_storage_objects through the API'
);
reset role;

-- Tests 41-44: orphaned_storage_objects() behaviour -------------------------------------
-- A: referenced by a menu item (with its thumbnail). B: unreferenced (with its thumbnail).
-- C: referenced by an archived, inactive reward. D: unreferenced but uploaded a minute ago.
-- E: unreferenced and created long ago, but re-uploaded (upsert) a minute ago.

delete from storage.objects where name like '%/18000000-%';

insert into public.menu_categories (id, name) values
  ('18000000-0000-4000-8000-000000000010', 'Test 18 category');
insert into public.menu_items (id, category_id, name, price_cents, image_path) values
  ('18000000-0000-4000-8000-000000000011', '18000000-0000-4000-8000-000000000010', 'Test 18 item', 100,
   'menu-images/items/18000000-0000-4000-8000-000000000011/' || repeat('a', 64) || '.webp');
insert into public.rewards (id, name, point_cost, is_active, archived_at, image_path) values
  ('18000000-0000-4000-8000-000000000012', 'Test 18 reward', 10, false, now(),
   'content-images/rewards/18000000-0000-4000-8000-000000000012/' || repeat('c', 64) || '.jpg');

insert into storage.objects (bucket_id, name, metadata, created_at, updated_at) values
  ('menu-images', 'items/18000000-0000-4000-8000-000000000011/' || repeat('a', 64) || '.webp', '{"size": 10}', now() - interval '2 days', now() - interval '2 days'),
  ('menu-images', 'items/18000000-0000-4000-8000-000000000011/' || repeat('a', 64) || '.thumb.webp', '{"size": 11}', now() - interval '2 days', now() - interval '2 days'),
  ('menu-images', 'items/18000000-0000-4000-8000-000000000011/' || repeat('b', 64) || '.webp', '{"size": 12}', now() - interval '2 days', now() - interval '2 days'),
  ('menu-images', 'items/18000000-0000-4000-8000-000000000011/' || repeat('b', 64) || '.thumb.webp', '{"size": 13}', now() - interval '2 days', now() - interval '2 days'),
  ('content-images', 'rewards/18000000-0000-4000-8000-000000000012/' || repeat('c', 64) || '.jpg', '{"size": 14}', now() - interval '2 days', now() - interval '2 days'),
  ('content-images', 'rewards/18000000-0000-4000-8000-000000000012/' || repeat('c', 64) || '.thumb.jpg', '{"size": 15}', now() - interval '2 days', now() - interval '2 days'),
  ('content-images', 'banners/18000000-0000-4000-8000-000000000013/' || repeat('d', 64) || '.webp', '{"size": 16}', now() - interval '1 minute', now() - interval '1 minute');
insert into storage.objects (bucket_id, name, metadata, created_at, updated_at) values
  ('content-images', 'banners/18000000-0000-4000-8000-000000000013/' || repeat('e', 64) || '.webp', '{"size": 17}', now() - interval '2 days', now() - interval '1 minute');

select results_eq(
  $$ select bucket_id, name, size_bytes from public.orphaned_storage_objects()
       where name like '%/18000000-%' order by name $$,
  $$ values
       ('menu-images'::text, 'items/18000000-0000-4000-8000-000000000011/' || repeat('b', 64) || '.thumb.webp', 13::bigint),
       ('menu-images'::text, 'items/18000000-0000-4000-8000-000000000011/' || repeat('b', 64) || '.webp', 12::bigint) $$,
  'only unreferenced objects older than 24 hours are reported, with their size'
);
select results_eq(
  $$ select name from public.orphaned_storage_objects(interval '0 seconds')
       where name like '%/18000000-%' order by name $$,
  $$ values
       ('banners/18000000-0000-4000-8000-000000000013/' || repeat('d', 64) || '.webp'),
       ('banners/18000000-0000-4000-8000-000000000013/' || repeat('e', 64) || '.webp'),
       ('items/18000000-0000-4000-8000-000000000011/' || repeat('b', 64) || '.thumb.webp'),
       ('items/18000000-0000-4000-8000-000000000011/' || repeat('b', 64) || '.webp') $$,
  'a zero grace period also reports recently written unreferenced objects'
);

-- Re-uploading B (uploadImage upserts: storage-api runs INSERT ... ON CONFLICT DO UPDATE,
-- whose update branch goes through the same admin policies as this UPDATE) bumps updated_at through storage's trigger and
-- restarts the grace period, so B is not deleted while the admin saves the row.
select pg_temp.act_as('18000000-0000-4000-8000-0000000000c3', 'admin');
set local role authenticated;
update storage.objects set metadata = metadata
  where bucket_id = 'menu-images' and name = 'items/18000000-0000-4000-8000-000000000011/' || repeat('b', 64) || '.webp';
reset role;
select results_eq(
  $$ select name from public.orphaned_storage_objects()
       where name like '%/18000000-%' order by name $$,
  $$ values ('items/18000000-0000-4000-8000-000000000011/' || repeat('b', 64) || '.thumb.webp') $$,
  'an admin re-upload restarts the grace period for that object'
);

-- Clearing the item's image makes its image and thumbnail orphans (B is still in its grace
-- period after the re-upload, so 3 of the 4 objects for the item are reported).
update public.menu_items set image_path = null where id = '18000000-0000-4000-8000-000000000011';
select is(
  (select count(*)::int from public.orphaned_storage_objects()
    where name like 'items/18000000-0000-4000-8000-000000000011/%'),
  3, 'an image the row no longer references becomes an orphan, thumbnail included'
);

-- Test 45: drift guard. Every public column whose name ends in image_path must be read by
-- orphaned_storage_objects() (as "select <column> from public.<table>"); otherwise images
-- referenced only from that column would be reported as orphans and deleted by DATA-15.
-- DATA-10 adds pages.hero_image_path and home_banners.image_path.
select is_empty(
  $$ select c.relname || '.' || a.attname
       from pg_attribute a
       join pg_class c on c.oid = a.attrelid
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
         and a.attnum > 0 and not a.attisdropped and a.attname ~ 'image_path$'
         and position(
           'select ' || a.attname || ' from public.' || c.relname || ' '
           in pg_get_functiondef('public.orphaned_storage_objects(interval)'::regprocedure)
         ) = 0 $$,
  'orphaned_storage_objects() reads every public image_path column'
);

select * from finish();
rollback;
