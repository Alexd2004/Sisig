-- pgTAP tests for the DATA-05 offer config and audience_params rules (AC1): the SQL
-- validators and the offers trigger that applies them.
--
-- The case table between the BEGIN and END markers is shared with Jest:
-- packages/api/src/offer-rules-drift.test.ts parses it and asserts that the zod mirror
-- (offerConfigErrors / offerAudienceParamsErrors in packages/api/src/offers.ts) returns the
-- same keys for every row, and test 1 below asserts the SQL does. Keep one row per line, in
-- the form ('config' | 'audience', '<type or audience>', '<json>', '{<sorted keys>}').
--
-- Fixtures use ids 18000000-... and names starting with "Test 18". Runs as postgres;
-- everything is rolled back at the end.

begin;
select plan(17);

create temp table offer_rule_cases (kind text, subject text, value text, expected text[]) on commit drop;

-- BEGIN offer rule cases
insert into offer_rule_cases (kind, subject, value, expected) values
  ('config', 'percent_off', '{"percent":10}', '{}'),
  ('config', 'percent_off', '{"percent":100,"max_discount_cents":500}', '{}'),
  ('config', 'percent_off', '{"percent":10,"max_discount_cents":null}', '{}'),
  ('config', 'percent_off', '{"percent":0}', '{offer_config.percent.out_of_range}'),
  ('config', 'percent_off', '{"percent":150}', '{offer_config.percent.out_of_range}'),
  ('config', 'percent_off', '{"percent":10.5}', '{offer_config.percent.invalid_type}'),
  ('config', 'percent_off', '{"percent":"10"}', '{offer_config.percent.invalid_type}'),
  ('config', 'percent_off', '{}', '{offer_config.percent.required}'),
  ('config', 'percent_off', '{"percent":null}', '{offer_config.percent.required}'),
  ('config', 'percent_off', '{"percent":10,"max_discount_cents":0}', '{offer_config.max_discount_cents.out_of_range}'),
  ('config', 'percent_off', '{"percent":10,"max_discount":5}', '{offer_config.unknown_key}'),
  ('config', 'percent_off', '{"percent":0,"max_discount_cents":1.5,"x":1}', '{offer_config.max_discount_cents.invalid_type,offer_config.percent.out_of_range,offer_config.unknown_key}'),
  ('config', 'percent_off', '[]', '{offer_config.not_object}'),
  ('config', 'percent_off', '10', '{offer_config.not_object}'),
  ('config', 'percent_off', 'null', '{offer_config.not_object}'),
  ('config', 'amount_off', '{"amount_cents":500}', '{}'),
  ('config', 'amount_off', '{"amount_cents":0}', '{offer_config.amount_cents.out_of_range}'),
  ('config', 'amount_off', '{"amount_cents":1000001}', '{offer_config.amount_cents.out_of_range}'),
  ('config', 'amount_off', '{}', '{offer_config.amount_cents.required}'),
  ('config', 'amount_off', '{"amount_cents":true}', '{offer_config.amount_cents.invalid_type}'),
  ('config', 'amount_off', '{"amount_cents":500,"percent":10}', '{offer_config.unknown_key}'),
  ('config', 'free_item', '{"menu_item_id":"18000000-0000-4000-8000-0000000000aa"}', '{}'),
  ('config', 'free_item', '{}', '{offer_config.menu_item_id.required}'),
  ('config', 'free_item', '{"menu_item_id":"not-a-uuid"}', '{offer_config.menu_item_id.invalid_type}'),
  ('config', 'free_item', '{"menu_item_id":42}', '{offer_config.menu_item_id.invalid_type}'),
  ('config', 'bogo', '{"buy_menu_item_id":"18000000-0000-4000-8000-0000000000aa","get_menu_item_id":"18000000-0000-4000-8000-0000000000aa"}', '{}'),
  ('config', 'bogo', '{"buy_category_id":"18000000-0000-4000-8000-0000000000aa","get_category_id":"18000000-0000-4000-8000-0000000000aa"}', '{}'),
  ('config', 'bogo', '{"buy_menu_item_id":"18000000-0000-4000-8000-0000000000aa"}', '{offer_config.bogo.get_target_required}'),
  ('config', 'bogo', '{"buy_menu_item_id":"18000000-0000-4000-8000-0000000000aa","buy_category_id":"18000000-0000-4000-8000-0000000000aa","get_menu_item_id":"18000000-0000-4000-8000-0000000000aa"}', '{offer_config.bogo.buy_target_required}'),
  ('config', 'bogo', '{}', '{offer_config.bogo.buy_target_required,offer_config.bogo.get_target_required}'),
  ('config', 'bogo', '{"buy_menu_item_id":"x","get_category_id":"18000000-0000-4000-8000-0000000000aa"}', '{offer_config.buy_menu_item_id.invalid_type}'),
  ('config', 'bogo', '{"buy_category_id":1,"get_menu_item_id":"y"}', '{offer_config.buy_category_id.invalid_type,offer_config.get_menu_item_id.invalid_type}'),
  ('config', 'bogo', '{"buy_menu_item_id":"18000000-0000-4000-8000-0000000000aa","get_category_id":"18000000-0000-4000-8000-0000000000aa","qty":2}', '{offer_config.unknown_key}'),
  ('config', 'bogo', '{"buy_menu_item_id":"18000000-0000-4000-8000-0000000000aa","get_category_id":false}', '{offer_config.get_category_id.invalid_type}'),
  ('config', 'bonus_points', '{"flat_points":100}', '{}'),
  ('config', 'bonus_points', '{"multiplier":2}', '{}'),
  ('config', 'bonus_points', '{"multiplier":5}', '{}'),
  ('config', 'bonus_points', '{"multiplier":1.5}', '{}'),
  ('config', 'bonus_points', '{"multiplier":10}', '{offer_config.multiplier.out_of_range}'),
  ('config', 'bonus_points', '{"multiplier":1}', '{offer_config.multiplier.out_of_range}'),
  ('config', 'bonus_points', '{"multiplier":"2"}', '{offer_config.multiplier.invalid_type}'),
  ('config', 'bonus_points', '{"flat_points":0}', '{offer_config.flat_points.out_of_range}'),
  ('config', 'bonus_points', '{"flat_points":100001}', '{offer_config.flat_points.out_of_range}'),
  ('config', 'bonus_points', '{"flat_points":2.5}', '{offer_config.flat_points.invalid_type}'),
  ('config', 'bonus_points', '{"flat_points":100,"multiplier":2}', '{offer_config.bonus_points.mode_required}'),
  ('config', 'bonus_points', '{}', '{offer_config.bonus_points.mode_required}'),
  ('audience', 'all', '{}', '{}'),
  ('audience', 'all', '{"days":3}', '{offer_audience_params.unknown_key}'),
  ('audience', 'all', '[]', '{offer_audience_params.not_object}'),
  ('audience', 'birthday_month', '{}', '{}'),
  ('audience', 'birthday_month', '{"month":5}', '{offer_audience_params.unknown_key}'),
  ('audience', 'new_members', '{"days":30}', '{}'),
  ('audience', 'new_members', '{}', '{offer_audience_params.days.required}'),
  ('audience', 'new_members', '{"days":0}', '{offer_audience_params.days.out_of_range}'),
  ('audience', 'new_members', '{"days":366}', '{offer_audience_params.days.out_of_range}'),
  ('audience', 'inactive', '{"days":730}', '{}'),
  ('audience', 'inactive', '{"days":731}', '{offer_audience_params.days.out_of_range}'),
  ('audience', 'inactive', '{"days":"30"}', '{offer_audience_params.days.invalid_type}'),
  ('audience', 'inactive', '{"days":30,"x":1}', '{offer_audience_params.unknown_key}');
-- END offer rule cases

-- Helpers ------------------------------------------------------------------

-- SQLSTATE, constraint name and DETAIL of the error a statement raises, as one string.
create or replace function pg_temp.error_parts(p_sql text)
returns text language plpgsql as $$
declare
  v_state text;
  v_constraint text;
  v_detail text;
begin
  execute p_sql;
  return 'no error';
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_constraint = constraint_name, v_detail = pg_exception_detail;
  return v_state || '|' || v_constraint || '|' || v_detail;
end $$;

-- Fixtures: a live and an archived category, a live and an archived item.
insert into public.menu_categories (id, name, sort_order, is_visible, archived_at) values
  ('18000000-0000-4000-8000-000000000101', 'Test 18 live category', 900, true, null),
  ('18000000-0000-4000-8000-000000000102', 'Test 18 archived category', 901, true, now());

insert into public.menu_items (id, category_id, name, price_cents, archived_at) values
  ('18000000-0000-4000-8000-000000000201', '18000000-0000-4000-8000-000000000101', 'Test 18 live item', 500, null),
  ('18000000-0000-4000-8000-000000000202', '18000000-0000-4000-8000-000000000101', 'Test 18 archived item', 500, now());

-- Test 1-2: the validators return exactly the expected keys for every shared case.
select is(
  (select array_agg(c.kind || ' ' || c.subject || ' ' || c.value order by c.kind, c.subject, c.value)
     from offer_rule_cases c
    where c.expected is distinct from case c.kind
      when 'config' then private.offer_config_errors(c.subject::public.offer_type, c.value::jsonb)
      else private.offer_audience_params_errors(c.subject::public.offer_audience, c.value::jsonb)
    end),
  null,
  'private.offer_config_errors and private.offer_audience_params_errors match every shared case'
);

select ok(
  (select count(*) from offer_rule_cases where kind = 'config') >= 40
  and (select count(distinct subject) from offer_rule_cases where kind = 'config') = 5
  and (select count(distinct subject) from offer_rule_cases where kind = 'audience') = 4,
  'the shared cases cover every offer_type and audience'
);

-- Tests 3-6: the AC1 examples are rejected by the database with their keys.
select throws_ok(
  $$insert into public.offers (title, offer_type, config) values ('Test 18 percent 0', 'percent_off', '{"percent": 0}')$$,
  '23514', 'offers_config_invalid: offer_config.percent.out_of_range',
  'percent 0 is rejected'
);

select throws_ok(
  $$insert into public.offers (title, offer_type, config) values ('Test 18 percent 150', 'percent_off', '{"percent": 150}')$$,
  '23514', 'offers_config_invalid: offer_config.percent.out_of_range',
  'percent 150 is rejected'
);

select throws_ok(
  $$insert into public.offers (title, offer_type, config) values ('Test 18 free item', 'free_item', '{}')$$,
  '23514', 'offers_config_invalid: offer_config.menu_item_id.required',
  'free_item without menu_item_id is rejected'
);

select throws_ok(
  $$insert into public.offers (title, offer_type, config) values ('Test 18 multiplier', 'bonus_points', '{"multiplier": 10}')$$,
  '23514', 'offers_config_invalid: offer_config.multiplier.out_of_range',
  'multiplier 10 is rejected'
);

-- Test 7: several errors are reported together, sorted.
select throws_ok(
  $$insert into public.offers (title, offer_type, config) values ('Test 18 bogo', 'bogo', '{"qty": 2}')$$,
  '23514', 'offers_config_invalid: offer_config.bogo.buy_target_required, offer_config.bogo.get_target_required, offer_config.unknown_key',
  'every config error is reported, sorted'
);

-- Test 8: the constraint name and the DETAIL carry the keys for the client.
select is(
  pg_temp.error_parts($$insert into public.offers (title, offer_type, config) values ('Test 18 detail', 'percent_off', '{"percent": 0, "x": 1}')$$),
  '23514|offers_config_invalid|offer_config.percent.out_of_range,offer_config.unknown_key',
  'the error names the offers_config_invalid constraint and lists the keys in DETAIL'
);

-- Tests 9-11: referenced menu rows must exist and not be archived.
select throws_ok(
  $$insert into public.offers (title, offer_type, config)
    values ('Test 18 archived item', 'free_item', '{"menu_item_id": "18000000-0000-4000-8000-000000000202"}')$$,
  '23514', 'offers_config_invalid: offer_config.menu_item_id.not_found',
  'free_item of an archived menu item is rejected'
);

select throws_ok(
  $$insert into public.offers (title, offer_type, config)
    values ('Test 18 bogo categories', 'bogo',
            '{"buy_category_id": "18000000-0000-4000-8000-000000000102", "get_menu_item_id": "18000000-0000-4000-8000-0000000002ff"}')$$,
  '23514', 'offers_config_invalid: offer_config.buy_category_id.not_found, offer_config.get_menu_item_id.not_found',
  'bogo of an archived category and a missing item is rejected'
);

select lives_ok(
  $$insert into public.offers (title, offer_type, config)
    values ('Test 18 free live item', 'free_item', '{"menu_item_id": "18000000-0000-4000-8000-000000000201"}'),
           ('Test 18 bogo live', 'bogo',
            '{"buy_category_id": "18000000-0000-4000-8000-000000000101", "get_menu_item_id": "18000000-0000-4000-8000-000000000201"}')$$,
  'offers of live menu items and categories are accepted'
);

-- Tests 12-14: audience_params.
select throws_ok(
  $$insert into public.offers (title, offer_type, config, audience)
    values ('Test 18 inactive', 'percent_off', '{"percent": 10}', 'inactive')$$,
  '23514', 'offers_audience_params_invalid: offer_audience_params.days.required',
  'an inactive audience without days is rejected'
);

select is(
  pg_temp.error_parts($$insert into public.offers (title, offer_type, config, audience_params)
    values ('Test 18 all days', 'percent_off', '{"percent": 10}', '{"days": 5}')$$),
  '23514|offers_audience_params_invalid|offer_audience_params.unknown_key',
  'audience all takes no params'
);

select lives_ok(
  $$insert into public.offers (title, offer_type, config, audience, audience_params)
    values ('Test 18 new members', 'amount_off', '{"amount_cents": 500}', 'new_members', '{"days": 30}')$$,
  'a new_members offer with days is accepted'
);

-- Tests 15-17: archiving a referenced item later does not block unrelated edits, but a
-- config edit re-checks it.
update public.menu_items set archived_at = now() where id = '18000000-0000-4000-8000-000000000201';

select lives_ok(
  $$update public.offers set title = 'Test 18 free live item (renamed)' where title = 'Test 18 free live item'$$,
  'an offer whose menu item was archived later can still be renamed'
);

select throws_ok(
  $$update public.offers
       set config = '{"buy_menu_item_id": "18000000-0000-4000-8000-000000000201", "get_category_id": "18000000-0000-4000-8000-000000000101"}'
     where title = 'Test 18 bogo live'$$,
  '23514', 'offers_config_invalid: offer_config.buy_menu_item_id.not_found',
  'changing config re-validates it, including the menu references'
);

select throws_ok(
  $$update public.offers set audience = 'all' where title = 'Test 18 new members'$$,
  '23514', 'offers_audience_params_invalid: offer_audience_params.unknown_key',
  'changing the audience re-validates audience_params'
);

select * from finish();
rollback;
