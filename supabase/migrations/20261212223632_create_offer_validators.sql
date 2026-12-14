-- DATA-05: offer types, audiences and their validation rules.
-- One concern: the offer_type and offer_audience enums and the pure functions that
-- validate an offer's config and audience_params JSON.
--
-- An offer's config is JSON whose shape depends on its offer_type, and its audience_params
-- depend on its audience. Each offer_type has its own validation function, and
-- private.offer_config_errors() dispatches to it. The functions are pure: they return the
-- sorted list of error keys for a value (empty when it is valid) and never read a table.
-- The offers trigger (next migration) calls them, adds the database-only checks (does the
-- referenced menu item or category exist) and raises.
--
-- The error keys are shared with packages/api/src/offers.ts, which runs the same rules in
-- zod so the admin forms (CMS-03) reject the same values with the same keys. The case
-- table in supabase/tests/database/18_offer_config.sql pins them: pgTAP runs it against
-- these functions and packages/api/src/offer-rules-drift.test.ts against offers.ts, and the
-- Jest test fails if a TS key has no case. To change a rule: a new migration with
-- `create or replace` on the function, the same change in offers.ts, and a case row.
--
-- Keys: offer_config.not_object, offer_config.unknown_key and
-- offer_config.<field>.required | invalid_type | out_of_range, plus
-- offer_config.bogo.buy_target_required, offer_config.bogo.get_target_required and
-- offer_config.bonus_points.mode_required for the exactly-one-of rules. audience_params
-- use the same pattern under offer_audience_params. A JSON null counts as absent.
-- Lists are sorted with the "C" collation so they compare equal to a JS sort.
--
-- No data is touched. Forward-only: no existing migration is edited.

create type public.offer_type as enum ('percent_off', 'amount_off', 'free_item', 'bogo', 'bonus_points');
create type public.offer_audience as enum ('all', 'new_members', 'birthday_month', 'inactive');

-- Field helpers ----------------------------------------------------------------

-- True when the key is present with a non-null value.
create or replace function private.offer_json_has(p_value jsonb, p_key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_typeof(p_value -> p_key) <> 'null', false)
$$;

-- Keys of p_value that are not in p_allowed, reported once as <prefix>.unknown_key.
create or replace function private.offer_json_unknown_key_errors(
  p_value jsonb,
  p_allowed text[],
  p_prefix text
)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case
    when exists (select 1 from jsonb_object_keys(p_value) k where k <> all (p_allowed))
      then array[p_prefix || '.unknown_key']
    else array[]::text[]
  end
$$;

-- An integer field between p_min and p_max (inclusive).
create or replace function private.offer_json_int_errors(
  p_value jsonb,
  p_key text,
  p_min numeric,
  p_max numeric,
  p_required boolean,
  p_prefix text
)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_field jsonb := p_value -> p_key;
  v_num numeric;
begin
  if not private.offer_json_has(p_value, p_key) then
    return case when p_required then array[p_prefix || '.' || p_key || '.required'] else array[]::text[] end;
  end if;
  if jsonb_typeof(v_field) <> 'number' then
    return array[p_prefix || '.' || p_key || '.invalid_type'];
  end if;
  v_num := v_field::numeric;
  if v_num % 1 <> 0 then
    return array[p_prefix || '.' || p_key || '.invalid_type'];
  end if;
  if v_num < p_min or v_num > p_max then
    return array[p_prefix || '.' || p_key || '.out_of_range'];
  end if;
  return array[]::text[];
end
$$;

-- A UUID string field.
create or replace function private.offer_json_uuid_errors(
  p_value jsonb,
  p_key text,
  p_required boolean,
  p_prefix text
)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
begin
  if not private.offer_json_has(p_value, p_key) then
    return case when p_required then array[p_prefix || '.' || p_key || '.required'] else array[]::text[] end;
  end if;
  if jsonb_typeof(p_value -> p_key) <> 'string'
     or (p_value ->> p_key) !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return array[p_prefix || '.' || p_key || '.invalid_type'];
  end if;
  return array[]::text[];
end
$$;

-- Sorted, de-duplicated keys ("C" collation, the same order as a JS sort of ASCII keys).
create or replace function private.offer_sorted_keys(p_keys text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(k order by k), array[]::text[])
    from (select distinct k collate "C" as k from unnest(p_keys) as u(k)) as d
$$;

-- One validation function per offer_type ------------------------------------------
-- Each takes a JSON object (the dispatcher handles non-objects).

-- percent_off: {"percent": 1-100, "max_discount_cents"?: 1-1000000}
create or replace function private.offer_config_errors_percent_off(p_config jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select private.offer_json_unknown_key_errors(p_config, array['percent', 'max_discount_cents'], 'offer_config')
      || private.offer_json_int_errors(p_config, 'percent', 1, 100, true, 'offer_config')
      || private.offer_json_int_errors(p_config, 'max_discount_cents', 1, 1000000, false, 'offer_config')
$$;

-- amount_off: {"amount_cents": 1-1000000}
create or replace function private.offer_config_errors_amount_off(p_config jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select private.offer_json_unknown_key_errors(p_config, array['amount_cents'], 'offer_config')
      || private.offer_json_int_errors(p_config, 'amount_cents', 1, 1000000, true, 'offer_config')
$$;

-- free_item: {"menu_item_id": uuid}
create or replace function private.offer_config_errors_free_item(p_config jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select private.offer_json_unknown_key_errors(p_config, array['menu_item_id'], 'offer_config')
      || private.offer_json_uuid_errors(p_config, 'menu_item_id', true, 'offer_config')
$$;

-- bogo: exactly one of buy_menu_item_id / buy_category_id, and exactly one of
-- get_menu_item_id / get_category_id. Buy one, get one: quantities are always 1.
create or replace function private.offer_config_errors_bogo(p_config jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select private.offer_json_unknown_key_errors(
           p_config,
           array['buy_menu_item_id', 'buy_category_id', 'get_menu_item_id', 'get_category_id'],
           'offer_config')
      || private.offer_json_uuid_errors(p_config, 'buy_menu_item_id', false, 'offer_config')
      || private.offer_json_uuid_errors(p_config, 'buy_category_id', false, 'offer_config')
      || private.offer_json_uuid_errors(p_config, 'get_menu_item_id', false, 'offer_config')
      || private.offer_json_uuid_errors(p_config, 'get_category_id', false, 'offer_config')
      || case
           when private.offer_json_has(p_config, 'buy_menu_item_id') = private.offer_json_has(p_config, 'buy_category_id')
             then array['offer_config.bogo.buy_target_required']
           else array[]::text[]
         end
      || case
           when private.offer_json_has(p_config, 'get_menu_item_id') = private.offer_json_has(p_config, 'get_category_id')
             then array['offer_config.bogo.get_target_required']
           else array[]::text[]
         end
$$;

-- bonus_points: exactly one of {"flat_points": 1-100000} or {"multiplier": > 1 and <= 5}.
create or replace function private.offer_config_errors_bonus_points(p_config jsonb)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_errors text[];
  v_multiplier numeric;
begin
  v_errors := private.offer_json_unknown_key_errors(p_config, array['flat_points', 'multiplier'], 'offer_config')
           || private.offer_json_int_errors(p_config, 'flat_points', 1, 100000, false, 'offer_config');

  if private.offer_json_has(p_config, 'multiplier') then
    if jsonb_typeof(p_config -> 'multiplier') <> 'number' then
      v_errors := v_errors || array['offer_config.multiplier.invalid_type'];
    else
      v_multiplier := (p_config -> 'multiplier')::numeric;
      if v_multiplier <= 1 or v_multiplier > 5 then
        v_errors := v_errors || array['offer_config.multiplier.out_of_range'];
      end if;
    end if;
  end if;

  if private.offer_json_has(p_config, 'flat_points') = private.offer_json_has(p_config, 'multiplier') then
    v_errors := v_errors || array['offer_config.bonus_points.mode_required'];
  end if;

  return v_errors;
end
$$;

-- Dispatcher -----------------------------------------------------------------------

create or replace function private.offer_config_errors(p_offer_type public.offer_type, p_config jsonb)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_config is null or jsonb_typeof(p_config) <> 'object' then
    return array['offer_config.not_object'];
  end if;

  return private.offer_sorted_keys(case p_offer_type
    when 'percent_off' then private.offer_config_errors_percent_off(p_config)
    when 'amount_off' then private.offer_config_errors_amount_off(p_config)
    when 'free_item' then private.offer_config_errors_free_item(p_config)
    when 'bogo' then private.offer_config_errors_bogo(p_config)
    when 'bonus_points' then private.offer_config_errors_bonus_points(p_config)
  end);
end
$$;

comment on function private.offer_config_errors(public.offer_type, jsonb) is
  'DATA-05: sorted error keys for an offer config (empty when valid). Mirrored by offerConfigErrors in packages/api/src/offers.ts.';

-- audience_params: all and birthday_month take none; new_members {"days": 1-365};
-- inactive {"days": 1-730}.
create or replace function private.offer_audience_params_errors(
  p_audience public.offer_audience,
  p_params jsonb
)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_params is null or jsonb_typeof(p_params) <> 'object' then
    return array['offer_audience_params.not_object'];
  end if;

  return private.offer_sorted_keys(case p_audience
    when 'all' then private.offer_json_unknown_key_errors(p_params, array[]::text[], 'offer_audience_params')
    when 'birthday_month' then private.offer_json_unknown_key_errors(p_params, array[]::text[], 'offer_audience_params')
    when 'new_members' then
      private.offer_json_unknown_key_errors(p_params, array['days'], 'offer_audience_params')
      || private.offer_json_int_errors(p_params, 'days', 1, 365, true, 'offer_audience_params')
    when 'inactive' then
      private.offer_json_unknown_key_errors(p_params, array['days'], 'offer_audience_params')
      || private.offer_json_int_errors(p_params, 'days', 1, 730, true, 'offer_audience_params')
  end);
end
$$;

comment on function private.offer_audience_params_errors(public.offer_audience, jsonb) is
  'DATA-05: sorted error keys for an offer''s audience_params (empty when valid). Mirrored by offerAudienceParamsErrors in packages/api/src/offers.ts.';

-- Internal only: the offers trigger (SECURITY DEFINER) calls them.
revoke execute on function private.offer_json_has(jsonb, text) from public, anon, authenticated, service_role;
revoke execute on function private.offer_json_unknown_key_errors(jsonb, text[], text) from public, anon, authenticated, service_role;
revoke execute on function private.offer_json_int_errors(jsonb, text, numeric, numeric, boolean, text) from public, anon, authenticated, service_role;
revoke execute on function private.offer_json_uuid_errors(jsonb, text, boolean, text) from public, anon, authenticated, service_role;
revoke execute on function private.offer_sorted_keys(text[]) from public, anon, authenticated, service_role;
revoke execute on function private.offer_config_errors_percent_off(jsonb) from public, anon, authenticated, service_role;
revoke execute on function private.offer_config_errors_amount_off(jsonb) from public, anon, authenticated, service_role;
revoke execute on function private.offer_config_errors_free_item(jsonb) from public, anon, authenticated, service_role;
revoke execute on function private.offer_config_errors_bogo(jsonb) from public, anon, authenticated, service_role;
revoke execute on function private.offer_config_errors_bonus_points(jsonb) from public, anon, authenticated, service_role;
revoke execute on function private.offer_config_errors(public.offer_type, jsonb) from public, anon, authenticated, service_role;
revoke execute on function private.offer_audience_params_errors(public.offer_audience, jsonb) from public, anon, authenticated, service_role;
