-- pgTAP tests for the DATA-10 CMS content tables: faq_items, legal_documents,
-- legal_acceptances, verses, pages and home_banners, plus current_legal_document,
-- list_users_missing_legal_acceptance and random_active_verse.
-- AC1: published legal documents are immutable; current_legal_document switches at effective_at.
-- AC2: acceptances record the exact version; the missing-acceptance list.
-- AC3: anon and customers see only published, in-window content; admins also see drafts.
-- AC4: home_banners.deep_link outside the allow-list is rejected.
-- AC5: the PLACEHOLDER seed (read first, before any fixture is added).
-- Fixtures use ids starting 16000000- and legal versions >= 101 (the seed uses version 1), and
-- queries filter on that prefix, so real rows added later do not break the tests.
-- Runs as postgres. Roles and JWT claims are switched with SET LOCAL; everything is rolled back.

begin;
select plan(128);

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

-- The fixture ids (prefix 16000000-) of a table that the current role can see, sorted.
create or replace function pg_temp.visible(p_table text)
returns text[] language plpgsql as $$
declare
  v_ids text[];
begin
  execute format(
    'select coalesce(array_agg(id::text order by id), ''{}'') from public.%I where id::text like ''16000000-%%''',
    p_table
  ) into v_ids;
  return v_ids;
end $$;

-- The PLACEHOLDER seed (AC5).
select is(
  (select count(*)::int from public.faq_items
    where id::text like 'cc000000-%' and question like 'PLACEHOLDER%' and answer_md like 'PLACEHOLDER%'),
  3,
  'the seed has three PLACEHOLDER FAQ items'
);

select results_eq(
  $$select doc_type::text, version, published_at is null, body_md like 'PLACEHOLDER draft.%'
      from public.legal_documents
     where id::text like 'cc000000-%'
     order by doc_type::text$$,
  $$values ('contest_rules', 1, true, true), ('loyalty_terms', 1, true, true),
           ('privacy_policy', 1, true, true), ('terms_of_service', 1, true, true)$$,
  'the seed has one unpublished PLACEHOLDER draft per legal document type'
);

select ok(
  exists (
    select 1 from public.verses
     where id::text like 'cc000000-%' and is_active
       and text like 'PLACEHOLDER%translation TBD%'
       and licence_note like '%translation TBD%'
       and translation_code = 'TBD'
  ),
  'the seed has an active PLACEHOLDER verse marked translation TBD'
);

select results_eq(
  $$select slug, is_published from public.pages where id::text like 'cc000000-%' order by slug$$,
  $$values ('about', true), ('contact', true), ('kurt', false)$$,
  'the seed has the about and contact pages and a draft kurt slug'
);

-- Fixtures (as postgres) -----------------------------------------------------

insert into auth.users (id, email) values
  ('16000000-0000-4000-8000-000000000001', 'cms-a@example.test'),
  ('16000000-0000-4000-8000-000000000002', 'cms-b@example.test'),
  ('16000000-0000-4000-8000-000000000003', 'cms-c@example.test'),
  ('16000000-0000-4000-8000-000000000004', 'cms-admin@example.test'),
  ('16000000-0000-4000-8000-000000000005', 'cms-staff@example.test');
update public.profiles set locale = 'fr-CA' where id = '16000000-0000-4000-8000-000000000003';
update public.user_roles set role = 'admin' where user_id = '16000000-0000-4000-8000-000000000004';
update public.user_roles set role = 'staff' where user_id = '16000000-0000-4000-8000-000000000005';

insert into public.faq_items (id, category, question, answer_md, is_published) values
  ('16000000-0000-4000-8000-000000000101', 'Test 16', 'Published?', 'Yes.', true),
  ('16000000-0000-4000-8000-000000000102', 'Test 16', 'Draft?', 'Yes.', false);

insert into public.pages (id, slug, title, body_md, is_published) values
  ('16000000-0000-4000-8000-000000000201', 'test-16-published', 'Published', 'Body.', true),
  ('16000000-0000-4000-8000-000000000202', 'test-16-draft', 'Draft', 'Body.', false);

insert into public.verses (id, reference, text, translation_code, licence_note, is_active, weight) values
  ('16000000-0000-4000-8000-000000000301', 'Test 16 ref 1', 'Test 16 text', 'TEST', 'Test licence', true, 1),
  ('16000000-0000-4000-8000-000000000302', 'Test 16 ref 2', 'Test 16 text', 'TEST', 'Test licence', false, 1000);

-- Live, scheduled, expired (ends_at is exclusive) and draft banners.
insert into public.home_banners (id, title, cta_label, deep_link, starts_at, ends_at, is_published) values
  ('16000000-0000-4000-8000-000000000401', 'Live', 'See rewards', 'sisig://rewards', now() - interval '1 hour', null, true),
  ('16000000-0000-4000-8000-000000000402', 'Scheduled', null, null, '2999-01-01', null, true),
  ('16000000-0000-4000-8000-000000000403', 'Expired', null, null, '2000-01-01', now(), true),
  ('16000000-0000-4000-8000-000000000404', 'Draft', null, null, now() - interval '1 hour', null, false);

-- L1: ToS v101 published and in effect now. L2: v102 draft for 2999-01-01, supersedes L1.
-- L3: v103 draft for 2999-03-01 (never published). LP: privacy v101 published, scheduled.
insert into public.legal_documents (id, doc_type, locale, version, body_md, effective_at, published_at, supersedes_id) values
  ('16000000-0000-4000-8000-000000000501', 'terms_of_service', 'en-CA', 101, 'Test 16 terms v101.', now(), now(), null),
  ('16000000-0000-4000-8000-000000000502', 'terms_of_service', 'en-CA', 102, 'Test 16 terms v102.', '2999-01-01', null,
   '16000000-0000-4000-8000-000000000501'),
  ('16000000-0000-4000-8000-000000000503', 'terms_of_service', 'en-CA', 103, 'Test 16 terms v103.', '2999-03-01', null, null),
  ('16000000-0000-4000-8000-000000000504', 'privacy_policy', 'en-CA', 101, 'Test 16 privacy.', '2999-01-01', now(), null);

-- Structure.
select columns_are('public', 'faq_items',
  array['id', 'locale', 'category', 'question', 'answer_md', 'sort_order', 'is_published', 'created_at', 'updated_at'],
  'faq_items has the expected columns');
select columns_are('public', 'legal_documents',
  array['id', 'doc_type', 'locale', 'version', 'body_md', 'effective_at', 'published_at', 'supersedes_id',
        'created_at', 'updated_at'],
  'legal_documents has the expected columns');
select columns_are('public', 'legal_acceptances',
  array['id', 'user_id', 'legal_document_id', 'accepted_at', 'app_version'],
  'legal_acceptances has the expected columns');
select columns_are('public', 'verses',
  array['id', 'reference', 'text', 'translation_code', 'licence_note', 'is_active', 'weight', 'created_at', 'updated_at'],
  'verses has the expected columns');
select columns_are('public', 'pages',
  array['id', 'slug', 'locale', 'title', 'body_md', 'hero_image_path', 'is_published', 'created_at', 'updated_at'],
  'pages has the expected columns');
select columns_are('public', 'home_banners',
  array['id', 'title', 'subtitle', 'image_path', 'cta_label', 'deep_link', 'starts_at', 'ends_at', 'sort_order',
        'is_published', 'created_at', 'updated_at'],
  'home_banners has the expected columns');
select enum_has_labels('public', 'legal_document_type',
  array['privacy_policy', 'terms_of_service', 'loyalty_terms', 'contest_rules'],
  'legal_document_type has the four document types');

-- RLS and policies.
select is(
  (select count(*)::int from pg_class
    where oid in ('public.faq_items'::regclass, 'public.legal_documents'::regclass,
                  'public.legal_acceptances'::regclass, 'public.verses'::regclass,
                  'public.pages'::regclass, 'public.home_banners'::regclass)
      and relrowsecurity),
  6,
  'RLS is enabled on all six CMS tables'
);
select policies_are('public', 'faq_items',
  array['Anyone can view published FAQ items', 'Admins can view all FAQ items', 'Admins can insert FAQ items',
        'Admins can update FAQ items', 'Admins can delete FAQ items'],
  'faq_items has the public read policy and the admin policies');
select policies_are('public', 'legal_documents',
  array['Anyone can view legal documents in effect', 'Admins can view all legal documents',
        'Admins can insert legal documents', 'Admins can update legal documents', 'Admins can delete legal documents'],
  'legal_documents has the public read policy and the admin policies');
select policies_are('public', 'legal_acceptances',
  array['Members can view their own legal acceptances', 'Admins can view all legal acceptances',
        'Members can accept published legal documents'],
  'legal_acceptances has the own-row and admin read policies and the own-row insert policy');
select policies_are('public', 'verses',
  array['Anyone can view active verses', 'Admins can view all verses', 'Admins can insert verses',
        'Admins can update verses', 'Admins can delete verses'],
  'verses has the public read policy and the admin policies');
select policies_are('public', 'pages',
  array['Anyone can view published pages', 'Admins can view all pages', 'Admins can insert pages',
        'Admins can update pages', 'Admins can delete pages'],
  'pages has the public read policy and the admin policies');
select policies_are('public', 'home_banners',
  array['Anyone can view live home banners', 'Admins can view all home banners', 'Admins can insert home banners',
        'Admins can update home banners', 'Admins can delete home banners'],
  'home_banners has the public read policy and the admin policies');

-- Grants. Content tables: everyone reads, authenticated writes (RLS limits it to
-- admins), service_role reads. legal_acceptances: no anon access; members insert three columns.
select table_privs_are('public', 'faq_items', 'anon', array['SELECT']::name[], 'anon can only SELECT faq_items');
select table_privs_are('public', 'faq_items', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']::name[],
  'authenticated has SELECT, INSERT, UPDATE and DELETE on faq_items');
select table_privs_are('public', 'legal_documents', 'anon', array['SELECT']::name[], 'anon can only SELECT legal_documents');
select table_privs_are('public', 'legal_documents', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']::name[],
  'authenticated has SELECT, INSERT, UPDATE and DELETE on legal_documents (no TRUNCATE)');
select table_privs_are('public', 'verses', 'anon', array['SELECT']::name[], 'anon can only SELECT verses');
select table_privs_are('public', 'verses', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']::name[],
  'authenticated has SELECT, INSERT, UPDATE and DELETE on verses');
select table_privs_are('public', 'pages', 'anon', array['SELECT']::name[], 'anon can only SELECT pages');
select table_privs_are('public', 'pages', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']::name[],
  'authenticated has SELECT, INSERT, UPDATE and DELETE on pages');
select table_privs_are('public', 'home_banners', 'anon', array['SELECT']::name[], 'anon can only SELECT home_banners');
select table_privs_are('public', 'home_banners', 'authenticated', array['SELECT', 'INSERT', 'UPDATE', 'DELETE']::name[],
  'authenticated has SELECT, INSERT, UPDATE and DELETE on home_banners');
select table_privs_are('public', 'legal_acceptances', 'anon', array[]::name[], 'anon has no access to legal_acceptances');
select table_privs_are('public', 'legal_acceptances', 'authenticated', array['SELECT']::name[],
  'authenticated has only table-level SELECT on legal_acceptances');
select column_privs_are('public', 'legal_acceptances', 'accepted_at', 'authenticated', array['SELECT']::name[],
  'authenticated cannot insert accepted_at');
select column_privs_are('public', 'legal_acceptances', 'legal_document_id', 'authenticated', array['SELECT', 'INSERT']::name[],
  'authenticated can insert legal_document_id');

-- Functions.
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('public', 'current_legal_document'), ('public', 'list_users_missing_legal_acceptance'),
                                     ('public', 'random_active_verse'), ('private', 'enforce_legal_documents_immutable'))
      and p.proconfig @> array['search_path=""']),
  4,
  'every DATA-10 function sets search_path to empty'
);
select is_definer('public', 'list_users_missing_legal_acceptance',
  array['legal_document_type', 'timestamp with time zone'],
  'list_users_missing_legal_acceptance is SECURITY DEFINER');

-- Constraints (as postgres).
select throws_ok(
  $$insert into public.faq_items (category, question, answer_md) values ('x', 'x', '<script>alert(1)</script>')$$,
  '23514', 'new row for relation "faq_items" violates check constraint "faq_items_answer_md_markdown_only"',
  'raw HTML in faq_items.answer_md is rejected');
select throws_ok(
  $$insert into public.faq_items (category, question, answer_md) values ('x', 'x', 'Click <!-- hidden -->')$$,
  '23514', 'new row for relation "faq_items" violates check constraint "faq_items_answer_md_markdown_only"',
  'an HTML comment in faq_items.answer_md is rejected');
select throws_ok(
  $$insert into public.faq_items (category, question, answer_md) values ('x', 'x', '[click](javascript:alert(1))')$$,
  '23514', 'new row for relation "faq_items" violates check constraint "faq_items_answer_md_markdown_only"',
  'a Markdown link to javascript: is rejected');
select throws_ok(
  $$insert into public.pages (slug, title, body_md) values ('test-16-ref', 'x', E'[x][1]\n\n[1]: JavaScript:alert(1)')$$,
  '23514', 'new row for relation "pages" violates check constraint "pages_body_md_markdown_only"',
  'a reference-style link to javascript: is rejected, whatever the case');
select lives_ok(
  $$insert into public.faq_items (category, question, answer_md) values ('Test 16', 'x', 'a < b, <3 and <= 5 are **fine**')$$,
  'plain Markdown with a less-than sign is accepted');
select throws_ok(
  $$insert into public.legal_documents (doc_type, version, body_md) values ('contest_rules', 199, '<b>bold</b>')$$,
  '23514', 'new row for relation "legal_documents" violates check constraint "legal_documents_body_md_markdown_only"',
  'raw HTML in legal_documents.body_md is rejected');
select throws_ok(
  $$insert into public.pages (slug, title, body_md) values ('test-16-html', 'x', '<img src=x onerror=alert(1)>')$$,
  '23514', 'new row for relation "pages" violates check constraint "pages_body_md_markdown_only"',
  'raw HTML in pages.body_md is rejected');
select throws_ok(
  $$insert into public.faq_items (locale, category, question, answer_md) values ('en-US', 'x', 'x', 'x')$$,
  '23514', 'new row for relation "faq_items" violates check constraint "faq_items_locale_valid"',
  'locales other than en-CA and fr-CA are rejected');
select throws_ok(
  $$insert into public.pages (slug, title) values ('About Us', 'x')$$,
  '23514', 'new row for relation "pages" violates check constraint "pages_slug_format"',
  'page slugs must be lowercase kebab-case');
select throws_ok(
  $$insert into public.pages (slug, title) values ('test-16-published', 'x')$$,
  '23505', 'duplicate key value violates unique constraint "pages_slug_locale_key"',
  'a slug is unique per locale');
select throws_ok(
  $$insert into public.legal_documents (doc_type, version, body_md, published_at) values ('contest_rules', 199, 'x', now())$$,
  '23514', 'new row for relation "legal_documents" violates check constraint "legal_documents_published_requires_effective_at"',
  'a legal document cannot be published without effective_at');
select throws_ok(
  $$insert into public.legal_documents (doc_type, version, body_md) values ('terms_of_service', 101, 'x')$$,
  '23505', 'duplicate key value violates unique constraint "legal_documents_doc_type_locale_version_key"',
  'a version number is unique per document type and locale');
select throws_ok(
  $$insert into public.home_banners (title, starts_at, ends_at) values ('x', '2030-01-02', '2030-01-01')$$,
  '23514', 'new row for relation "home_banners" violates check constraint "home_banners_window_order"',
  'a banner cannot end before it starts');
select throws_ok(
  $$insert into public.home_banners (title, cta_label) values ('x', 'Go')$$,
  '23514', 'new row for relation "home_banners" violates check constraint "home_banners_cta_complete"',
  'a banner call to action needs both a label and a deep link');
select throws_ok(
  $$insert into public.verses (reference, text, translation_code, licence_note, weight) values ('x', 'x', 'x', 'x', 0)$$,
  '23514', 'new row for relation "verses" violates check constraint "verses_weight_range"',
  'verse weight must be at least 1');
select throws_ok(
  $$insert into public.verses (reference, text, translation_code, licence_note, weight) values ('x', 'x', 'x', 'x', 1001)$$,
  '23514', 'new row for relation "verses" violates check constraint "verses_weight_range"',
  'verse weight must be at most 1000');
select throws_ok(
  $$insert into public.pages (slug, title) values (repeat('a', 65), 'x')$$,
  '23514', 'new row for relation "pages" violates check constraint "pages_slug_format"',
  'page slugs are at most 64 characters');
select throws_ok(
  $$insert into public.legal_documents (doc_type, version, body_md) values ('contest_rules', 0, 'x')$$,
  '23514', 'new row for relation "legal_documents" violates check constraint "legal_documents_version_positive"',
  'legal document versions start at 1');
select throws_ok(
  $$insert into public.legal_documents (id, doc_type, version, body_md, supersedes_id)
    values ('16000000-0000-4000-8000-000000000599', 'contest_rules', 199, 'x', '16000000-0000-4000-8000-000000000599')$$,
  '23514', 'new row for relation "legal_documents" violates check constraint "legal_documents_supersedes_not_self"',
  'a legal document cannot supersede itself');
select throws_ok(
  $$insert into public.legal_acceptances (user_id, legal_document_id, app_version)
    values ('16000000-0000-4000-8000-000000000002', '16000000-0000-4000-8000-000000000501', 'v1')$$,
  '23514', 'new row for relation "legal_acceptances" violates check constraint "legal_acceptances_app_version_format"',
  'app_version must be x.y.z');

-- Deep_link allow-list (AC4).
select lives_ok(
  $$insert into public.home_banners (title, cta_label, deep_link) values
      ('Test 16 ok 1', 'Go', 'sisig://rewards'),
      ('Test 16 ok 2', 'Go', 'sisig://item/3e000000-0000-4000-8000-000000000201'),
      ('Test 16 ok 3', 'Go', 'sisig://offers/16000000-0000-4000-8000-000000000999'),
      ('Test 16 ok 4', 'Go', 'https://www.ubereats.com/ca/store/placeholder'),
      ('Test 16 ok 5', 'Go', 'https://ubereats.com')$$,
  'allow-listed deep links are accepted');

create or replace function pg_temp.bad_link(p_link text)
returns void language sql as $$
  insert into public.home_banners (title, cta_label, deep_link) values ('Test 16 bad', 'Go', p_link)
$$;

select throws_ok($$select pg_temp.bad_link('https://evil.example.com/')$$,
  '23514', 'new row for relation "home_banners" violates check constraint "home_banners_deep_link_allowed"',
  'a deep link to another host is rejected');
select throws_ok($$select pg_temp.bad_link('https://ubereats.com@evil.example.com/')$$,
  '23514', 'new row for relation "home_banners" violates check constraint "home_banners_deep_link_allowed"',
  'a deep link with userinfo before another host is rejected');
select throws_ok($$select pg_temp.bad_link('https://ubereats.com.evil.example/x')$$,
  '23514', 'new row for relation "home_banners" violates check constraint "home_banners_deep_link_allowed"',
  'a deep link to a look-alike host is rejected');
select throws_ok($$select pg_temp.bad_link('http://www.ubereats.com/')$$,
  '23514', 'new row for relation "home_banners" violates check constraint "home_banners_deep_link_allowed"',
  'a plain http deep link is rejected');
select throws_ok($$select pg_temp.bad_link('https://www.ubereats.com/ca?next=https://evil.example.com')$$,
  '23514', 'new row for relation "home_banners" violates check constraint "home_banners_deep_link_allowed"',
  'a deep link with a query string is rejected');
select throws_ok($$select pg_temp.bad_link('sisig://item/not-a-uuid')$$,
  '23514', 'new row for relation "home_banners" violates check constraint "home_banners_deep_link_allowed"',
  'an item deep link without a uuid is rejected');
select throws_ok($$select pg_temp.bad_link('sisig://admin')$$,
  '23514', 'new row for relation "home_banners" violates check constraint "home_banners_deep_link_allowed"',
  'a deep link to a route outside the allow-list is rejected');
select throws_ok($$select pg_temp.bad_link('sisig://rewards/extra')$$,
  '23514', 'new row for relation "home_banners" violates check constraint "home_banners_deep_link_allowed"',
  'a deep link with extra path segments is rejected');
select throws_ok($$select pg_temp.bad_link('javascript:alert(1)')$$,
  '23514', 'new row for relation "home_banners" violates check constraint "home_banners_deep_link_allowed"',
  'a javascript: deep link is rejected');

-- Anon sees only published, in-window content (AC3).
set local role anon;
select pg_temp.act_anon();

select is(pg_temp.visible('faq_items'), array['16000000-0000-4000-8000-000000000101'], 'anon sees only published FAQ items');
select is(pg_temp.visible('pages'), array['16000000-0000-4000-8000-000000000201'], 'anon sees only published pages');
select is(pg_temp.visible('verses'), array['16000000-0000-4000-8000-000000000301'], 'anon sees only active verses');
select is(pg_temp.visible('home_banners'), array['16000000-0000-4000-8000-000000000401'],
  'anon sees only published banners inside their window');
select is(pg_temp.visible('legal_documents'), array['16000000-0000-4000-8000-000000000501'],
  'anon sees only published legal documents already in effect');
select throws_ok($$select * from public.legal_acceptances$$,
  '42501', 'permission denied for table legal_acceptances', 'anon cannot read legal_acceptances');

reset role;

-- A customer sees the same (AC3).
set local role authenticated;
select pg_temp.act_as('16000000-0000-4000-8000-000000000001', 'customer');

select is(pg_temp.visible('faq_items'), array['16000000-0000-4000-8000-000000000101'], 'a customer sees only published FAQ items');
select is(pg_temp.visible('pages'), array['16000000-0000-4000-8000-000000000201'], 'a customer sees only published pages');
select is(pg_temp.visible('verses'), array['16000000-0000-4000-8000-000000000301'], 'a customer sees only active verses');
select is(pg_temp.visible('home_banners'), array['16000000-0000-4000-8000-000000000401'],
  'a customer sees only published banners inside their window');
select is(pg_temp.visible('legal_documents'), array['16000000-0000-4000-8000-000000000501'],
  'a customer sees only published legal documents already in effect');

-- An admin also sees drafts, inactive, scheduled and expired content (AC3).
select pg_temp.act_as('16000000-0000-4000-8000-000000000004', 'admin');

select is(pg_temp.visible('faq_items'),
  array['16000000-0000-4000-8000-000000000101', '16000000-0000-4000-8000-000000000102'], 'an admin sees draft FAQ items');
select is(pg_temp.visible('pages'),
  array['16000000-0000-4000-8000-000000000201', '16000000-0000-4000-8000-000000000202'], 'an admin sees draft pages');
select is(pg_temp.visible('verses'),
  array['16000000-0000-4000-8000-000000000301', '16000000-0000-4000-8000-000000000302'], 'an admin sees inactive verses');
select is(pg_temp.visible('home_banners'),
  array['16000000-0000-4000-8000-000000000401', '16000000-0000-4000-8000-000000000402',
        '16000000-0000-4000-8000-000000000403', '16000000-0000-4000-8000-000000000404'],
  'an admin sees scheduled, expired and draft banners');
select is(pg_temp.visible('legal_documents'),
  array['16000000-0000-4000-8000-000000000501', '16000000-0000-4000-8000-000000000502',
        '16000000-0000-4000-8000-000000000503', '16000000-0000-4000-8000-000000000504'],
  'an admin sees draft and scheduled legal documents');

reset role;

-- Only admins write content.
set local role anon;
select pg_temp.act_anon();
select throws_ok(
  $$insert into public.faq_items (category, question, answer_md) values ('x', 'x', 'x')$$,
  '42501', 'permission denied for table faq_items', 'anon cannot insert into faq_items');
reset role;

set local role authenticated;
select pg_temp.act_as('16000000-0000-4000-8000-000000000001', 'customer');
select throws_ok(
  $$insert into public.faq_items (category, question, answer_md) values ('x', 'x', 'x')$$,
  '42501', 'new row violates row-level security policy for table "faq_items"', 'a customer cannot insert FAQ items');
select throws_ok(
  $$insert into public.legal_documents (doc_type, version, body_md) values ('contest_rules', 199, 'x')$$,
  '42501', 'new row violates row-level security policy for table "legal_documents"', 'a customer cannot insert legal documents');
select lives_ok(
  $$update public.faq_items set question = 'hacked' where id::text like '16000000-%';
    delete from public.home_banners where id::text like '16000000-%'$$,
  'a customer update or delete runs but RLS matches no rows');

select pg_temp.act_as('16000000-0000-4000-8000-000000000005', 'staff');
select throws_ok(
  $$insert into public.pages (slug, title) values ('test-16-staff', 'x')$$,
  '42501', 'new row violates row-level security policy for table "pages"', 'staff cannot insert pages');
reset role;

select is(
  (select count(*)::int from public.faq_items where question = 'hacked')
    + (select count(*)::int from public.home_banners where id::text like '16000000-0000-4000-8000-00000000040%'),
  4,
  'the customer update and delete changed nothing'
);

-- An admin can insert, update and delete on every content table.
set local role authenticated;
select pg_temp.act_as('16000000-0000-4000-8000-000000000004', 'admin');
select lives_ok(
  $$insert into public.faq_items (id, category, question, answer_md) values ('16000000-0000-4000-8000-000000000111', 'Test 16', 'new', 'x');
    update public.faq_items set question = 'edited' where id = '16000000-0000-4000-8000-000000000111';
    delete from public.faq_items where id = '16000000-0000-4000-8000-000000000102';
    insert into public.pages (id, slug, title) values ('16000000-0000-4000-8000-000000000211', 'test-16-admin', 'new');
    update public.pages set title = 'edited' where id = '16000000-0000-4000-8000-000000000211';
    delete from public.pages where id = '16000000-0000-4000-8000-000000000202';
    insert into public.verses (id, reference, text, translation_code, licence_note) values ('16000000-0000-4000-8000-000000000311', 'new', 'x', 'x', 'x');
    update public.verses set reference = 'edited' where id = '16000000-0000-4000-8000-000000000311';
    delete from public.verses where id = '16000000-0000-4000-8000-000000000302';
    insert into public.home_banners (id, title) values ('16000000-0000-4000-8000-000000000411', 'new');
    update public.home_banners set title = 'edited' where id = '16000000-0000-4000-8000-000000000411';
    delete from public.home_banners where id = '16000000-0000-4000-8000-000000000404';
    insert into public.legal_documents (id, doc_type, version, body_md) values ('16000000-0000-4000-8000-000000000511', 'contest_rules', 199, 'new');
    update public.legal_documents set body_md = 'edited' where id = '16000000-0000-4000-8000-000000000511';
    delete from public.legal_documents where id = '16000000-0000-4000-8000-000000000511'$$,
  'an admin can insert, update and delete drafts on every content table');
reset role;

select results_eq(
  $$select 'faq', question from public.faq_items where id = '16000000-0000-4000-8000-000000000111'
    union all select 'page', title from public.pages where id = '16000000-0000-4000-8000-000000000211'
    union all select 'verse', reference from public.verses where id = '16000000-0000-4000-8000-000000000311'
    union all select 'banner', title from public.home_banners where id = '16000000-0000-4000-8000-000000000411'
    union all select 'deleted', count(*)::text from (
      select id from public.faq_items where id = '16000000-0000-4000-8000-000000000102'
      union all select id from public.pages where id = '16000000-0000-4000-8000-000000000202'
      union all select id from public.verses where id = '16000000-0000-4000-8000-000000000302'
      union all select id from public.home_banners where id = '16000000-0000-4000-8000-000000000404'
      union all select id from public.legal_documents where id = '16000000-0000-4000-8000-000000000511') d$$,
  $$values ('faq', 'edited'), ('page', 'edited'), ('verse', 'edited'), ('banner', 'edited'), ('deleted', '0')$$,
  'the admin inserts and updates are stored and the deletes removed the rows');

-- Published legal documents are immutable (AC1).
set local role authenticated;
select pg_temp.act_as('16000000-0000-4000-8000-000000000004', 'admin');

select throws_ok(
  $$update public.legal_documents set body_md = 'changed' where id = '16000000-0000-4000-8000-000000000501'$$,
  '23001', 'legal_documents is immutable once published: UPDATE is not allowed',
  'an admin cannot edit a published legal document');
select throws_ok(
  $$update public.legal_documents set published_at = null where id = '16000000-0000-4000-8000-000000000501'$$,
  '23001', 'legal_documents is immutable once published: UPDATE is not allowed',
  'an admin cannot unpublish a legal document');
select throws_ok(
  $$delete from public.legal_documents where id = '16000000-0000-4000-8000-000000000501'$$,
  '23001', 'legal_documents is immutable once published: DELETE is not allowed',
  'an admin cannot delete a published legal document');
select lives_ok(
  $$update public.legal_documents set body_md = 'Test 16 terms v102, revised.' where id = '16000000-0000-4000-8000-000000000502'$$,
  'an admin can still edit a draft');
select throws_ok(
  $$update public.legal_documents set published_at = now(), effective_at = now() - interval '1 day'
     where id = '16000000-0000-4000-8000-000000000503'$$,
  '23514', 'legal_documents effective_at cannot be in the past when publishing',
  'a version cannot be published with a past effective_at');
select pg_temp.act_as('16000000-0000-4000-8000-000000000001', 'admin');
select throws_ok(
  $$update public.legal_documents set published_at = now() where id = '16000000-0000-4000-8000-000000000503'$$,
  '42501', 'Only admins can publish legal documents',
  'publishing re-checks user_roles: an admin claim in the JWT is not enough');
select pg_temp.act_as('16000000-0000-4000-8000-000000000004', 'admin');
select lives_ok(
  $$update public.legal_documents set published_at = '2000-01-01' where id = '16000000-0000-4000-8000-000000000502'$$,
  'an admin publishes v102 by setting published_at');
select throws_ok(
  $$update public.legal_documents set body_md = 'changed' where id = '16000000-0000-4000-8000-000000000502'$$,
  '23001', 'legal_documents is immutable once published: UPDATE is not allowed',
  'v102 is immutable once published');
reset role;

select throws_ok(
  $$update public.legal_documents set body_md = 'changed' where id = '16000000-0000-4000-8000-000000000501'$$,
  '23001', 'legal_documents is immutable once published: UPDATE is not allowed',
  'postgres cannot edit a published legal document either');
select is(
  (select published_at from public.legal_documents where id = '16000000-0000-4000-8000-000000000502'),
  now(),
  'publishing stamps the server time, not the value sent');

-- Current_legal_document switches at effective_at (AC1).
select is((public.current_legal_document('terms_of_service', 'en-CA')).id,
  '16000000-0000-4000-8000-000000000501'::uuid, 'v101 is the current terms of service now');
select is((public.current_legal_document('terms_of_service', 'en-CA', '2999-01-01'::timestamptz - interval '1 microsecond')).id,
  '16000000-0000-4000-8000-000000000501'::uuid, 'v101 is still current just before v102 takes effect');
select is((public.current_legal_document('terms_of_service', 'en-CA', '2999-01-01')).id,
  '16000000-0000-4000-8000-000000000502'::uuid, 'v102 is current from its effective_at');
select is((public.current_legal_document('contest_rules', 'fr-CA')).id, null::uuid,
  'no published version gives a row of NULLs');

set local role authenticated;
select pg_temp.act_as('16000000-0000-4000-8000-000000000004', 'admin');
select is((public.current_legal_document('terms_of_service', 'en-CA', '2999-06-01')).id,
  '16000000-0000-4000-8000-000000000502'::uuid, 'a later draft (v103) never becomes current, even for an admin');
reset role;

set local role anon;
select pg_temp.act_anon();
select is((public.current_legal_document('terms_of_service', 'en-CA')).id,
  '16000000-0000-4000-8000-000000000501'::uuid, 'anon gets the version in effect');
select is((public.current_legal_document('terms_of_service', 'en-CA', '2999-06-01')).id,
  '16000000-0000-4000-8000-000000000501'::uuid, 'anon cannot see a scheduled version before it takes effect');
reset role;

-- Acceptances (AC2).
set local role authenticated;
select pg_temp.act_as('16000000-0000-4000-8000-000000000001', 'customer');

select lives_ok(
  $$insert into public.legal_acceptances (user_id, legal_document_id, app_version)
    values ('16000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000501', '1.2.3')$$,
  'a member records their acceptance of the current terms');
select throws_ok(
  $$insert into public.legal_acceptances (user_id, legal_document_id)
    values ('16000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000501')$$,
  '23505', 'duplicate key value violates unique constraint "legal_acceptances_user_id_legal_document_id_key"',
  'accepting the same version twice is rejected');
select throws_ok(
  $$insert into public.legal_acceptances (user_id, legal_document_id)
    values ('16000000-0000-4000-8000-000000000002', '16000000-0000-4000-8000-000000000501')$$,
  '42501', 'new row violates row-level security policy for table "legal_acceptances"',
  'a member cannot record an acceptance for someone else');
select throws_ok(
  $$insert into public.legal_acceptances (user_id, legal_document_id)
    values ('16000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000503')$$,
  '42501', 'new row violates row-level security policy for table "legal_acceptances"',
  'a member cannot accept a draft');
select throws_ok(
  $$insert into public.legal_acceptances (user_id, legal_document_id)
    values ('16000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000504')$$,
  '42501', 'new row violates row-level security policy for table "legal_acceptances"',
  'a member cannot accept a version that is not in effect yet');
select throws_ok(
  $$insert into public.legal_acceptances (user_id, legal_document_id, accepted_at)
    values ('16000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000504', '2000-01-01')$$,
  '42501', 'permission denied for table legal_acceptances',
  'a member cannot set accepted_at');
select throws_ok(
  $$update public.legal_acceptances set app_version = '9.9.9' where user_id = '16000000-0000-4000-8000-000000000001'$$,
  '42501', 'permission denied for table legal_acceptances',
  'a member cannot change an acceptance');
select throws_ok(
  $$delete from public.legal_acceptances where user_id = '16000000-0000-4000-8000-000000000001'$$,
  '42501', 'permission denied for table legal_acceptances',
  'a member cannot delete an acceptance');
reset role;

select results_eq(
  $$select legal_document_id, app_version, accepted_at = now() from public.legal_acceptances
     where user_id = '16000000-0000-4000-8000-000000000001'$$,
  $$values ('16000000-0000-4000-8000-000000000501'::uuid, '1.2.3'::text, true)$$,
  'the acceptance records the exact version, the app version and the server time');

insert into public.legal_acceptances (user_id, legal_document_id) values
  ('16000000-0000-4000-8000-000000000002', '16000000-0000-4000-8000-000000000501');

set local role authenticated;
select pg_temp.act_as('16000000-0000-4000-8000-000000000001', 'customer');
select is(
  (select array_agg(user_id::text) from public.legal_acceptances where user_id::text like '16000000-%'),
  array['16000000-0000-4000-8000-000000000001'],
  'a member sees only their own acceptances');
select pg_temp.act_as('16000000-0000-4000-8000-000000000004', 'admin');
select is(
  (select count(*)::int from public.legal_acceptances where user_id::text like '16000000-%'),
  2,
  'an admin sees every acceptance');

-- Who has not accepted the current terms (AC2). C is fr-CA and falls back to the en-CA version.
create or replace function pg_temp.missing(p_at timestamptz default now())
returns table (user_id uuid, legal_document_id uuid)
language sql as $$
  select m.user_id, m.legal_document_id
    from public.list_users_missing_legal_acceptance('terms_of_service', p_at) m
   where m.user_id::text like '16000000-%'
   order by m.user_id
$$;

select results_eq(
  $$select * from pg_temp.missing()$$,
  $$values ('16000000-0000-4000-8000-000000000003'::uuid, '16000000-0000-4000-8000-000000000501'::uuid),
           ('16000000-0000-4000-8000-000000000004', '16000000-0000-4000-8000-000000000501'),
           ('16000000-0000-4000-8000-000000000005', '16000000-0000-4000-8000-000000000501')$$,
  'members who have not accepted v101 are listed, and a fr-CA member falls back to the en-CA version');
select results_eq(
  $$select * from pg_temp.missing('2999-01-02')$$,
  $$values ('16000000-0000-4000-8000-000000000001'::uuid, '16000000-0000-4000-8000-000000000502'::uuid),
           ('16000000-0000-4000-8000-000000000002', '16000000-0000-4000-8000-000000000502'),
           ('16000000-0000-4000-8000-000000000003', '16000000-0000-4000-8000-000000000502'),
           ('16000000-0000-4000-8000-000000000004', '16000000-0000-4000-8000-000000000502'),
           ('16000000-0000-4000-8000-000000000005', '16000000-0000-4000-8000-000000000502')$$,
  'once v102 is in effect everyone must accept it again');
reset role;

insert into public.legal_acceptances (user_id, legal_document_id) values
  ('16000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000502');
insert into public.legal_documents (id, doc_type, locale, version, body_md, effective_at, published_at) values
  ('16000000-0000-4000-8000-000000000521', 'terms_of_service', 'fr-CA', 101, 'Test 16 conditions v101.', now(), now());

set local role authenticated;
select pg_temp.act_as('16000000-0000-4000-8000-000000000004', 'admin');
select results_eq(
  $$select * from pg_temp.missing('2999-01-02')$$,
  $$values ('16000000-0000-4000-8000-000000000002'::uuid, '16000000-0000-4000-8000-000000000502'::uuid),
           ('16000000-0000-4000-8000-000000000003', '16000000-0000-4000-8000-000000000521'),
           ('16000000-0000-4000-8000-000000000004', '16000000-0000-4000-8000-000000000502'),
           ('16000000-0000-4000-8000-000000000005', '16000000-0000-4000-8000-000000000502')$$,
  'a member who accepted v102 drops off the list, and a fr-CA member needs the fr-CA version once it exists');

select pg_temp.act_as('16000000-0000-4000-8000-000000000001', 'customer');
select throws_ok(
  $$select * from public.list_users_missing_legal_acceptance()$$,
  '42501', 'Only admins can list missing legal acceptances',
  'a customer cannot list missing acceptances');
select pg_temp.act_as('16000000-0000-4000-8000-000000000001', 'admin');
select throws_ok(
  $$select * from public.list_users_missing_legal_acceptance()$$,
  '42501', 'Only admins can list missing legal acceptances',
  'an admin claim in the JWT is not enough: the role is re-checked in user_roles');
reset role;

set local role anon;
select pg_temp.act_anon();
select throws_ok(
  $$select * from public.list_users_missing_legal_acceptance()$$,
  '42501', 'permission denied for function list_users_missing_legal_acceptance',
  'anon cannot call list_users_missing_legal_acceptance');
reset role;

select lives_ok(
  $$delete from auth.users where id = '16000000-0000-4000-8000-000000000002'$$,
  'deleting a member succeeds');
select is(
  (select count(*)::int from public.legal_acceptances where user_id = '16000000-0000-4000-8000-000000000002'),
  0,
  'deleting a member deletes their acceptances');

-- random_active_verse: weighted, active only. Deactivate every other verse first.
update public.verses set is_active = false where id::text not like '16000000-%';
insert into public.verses (id, reference, text, translation_code, licence_note, is_active, weight) values
  ('16000000-0000-4000-8000-000000000321', 'Test 16 heavy', 'x', 'TEST', 'x', true, 1000),
  ('16000000-0000-4000-8000-000000000322', 'Test 16 inactive', 'x', 'TEST', 'x', false, 1000);

create or replace function pg_temp.draws(p_n integer)
returns text[] language sql volatile as $$
  select array_agg((public.random_active_verse()).id::text) from generate_series(1, p_n)
$$;

set local role anon;
select pg_temp.act_anon();
select ok(
  pg_temp.draws(200) <@ array['16000000-0000-4000-8000-000000000301', '16000000-0000-4000-8000-000000000321'],
  'random_active_verse only returns active verses');
select cmp_ok(
  (select count(*)::int from unnest(pg_temp.draws(200)) as d(id) where d.id = '16000000-0000-4000-8000-000000000321'),
  '>', 150,
  'random_active_verse favours the verse with the higher weight (1000 to 1)');
reset role;

set local role authenticated;
select pg_temp.act_as('16000000-0000-4000-8000-000000000004', 'admin');
select ok(
  not ('16000000-0000-4000-8000-000000000322' = any (pg_temp.draws(200))),
  'random_active_verse never returns an inactive verse, even to an admin who can read it');
reset role;

update public.verses set is_active = false;
select is((public.random_active_verse()).id, null::uuid, 'random_active_verse returns a row of NULLs when no verse is active');

select * from finish();
rollback;
