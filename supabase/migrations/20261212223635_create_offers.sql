-- DATA-05: offers.
-- One concern: the public.offers table, its rules trigger, policies and grants.
--
-- An offer is a promotion members claim in the app and redeem at the counter or at pickup
-- (OFFR tickets). Its offer_type decides the shape of config (validated by
-- private.offer_config_errors, previous migration); its audience decides who may claim it
-- and audience_params tune that rule (for example {"days": 30}).
--
-- Rules:
--   * Row rules are named CHECK constraints: the window (ends_at after starts_at),
--     per_user_limit >= 1, total_cap >= 1 and never below claimed_count, non-negative money.
--     The constraint names are the error keys the shared zod schema uses for the same rules.
--   * private.enforce_offer_rules (BEFORE INSERT OR UPDATE) validates config and
--     audience_params and raises 23514 with constraint offers_config_invalid or
--     offers_audience_params_invalid, the message "<constraint>: <keys>" and DETAIL the
--     comma-separated keys. It also checks that the menu items and categories that config
--     references exist and are not archived (keys offer_config.<field>.not_found). It only
--     re-validates when offer_type, config, audience or audience_params change, so archiving
--     a menu item never blocks unrelated edits to a live offer.
--   * Material-field lock: once claimed_count > 0, offer_type and config cannot change
--     (55000, message starting "offers_material_locked"). The admin duplicates the offer
--     instead, so the reward itself never changes under members who already claimed it.
--     Only those two columns are locked (as the ticket specifies): min_spend_cents,
--     redeemable_channels, the dates and the limits stay editable.
--   * claimed_count is maintained by the offer_claims trigger (next migration): every claim
--     made counts once, and nothing decrements it yet (voiding is OFFR work). It starts at
--     0 on insert and clients cannot write it (column grants below).
--   * updated_at is set by the trigger when anything other than claimed_count changes.
--
-- Reads: anyone (anon included) sees live offers: active, not archived and inside the
-- optional starts_at/ends_at window. Staff see every offer (redemption and admin screens).
-- Writes: admins and owners only (public.is_admin(), as app_config), through column grants
-- that leave out id, claimed_count, created_at and updated_at. There is no DELETE grant:
-- archived_at is the soft delete, and claims reference offers with ON DELETE RESTRICT.
--
-- Forward-only: no existing migration is edited.

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  terms text,
  image_path text,
  offer_type public.offer_type not null,
  config jsonb not null default '{}',
  min_spend_cents integer not null default 0,
  starts_at timestamp with time zone,
  ends_at timestamp with time zone,
  audience public.offer_audience not null default 'all',
  audience_params jsonb not null default '{}',
  per_user_limit integer not null default 1,
  total_cap integer,
  claimed_count integer not null default 0,
  claim_validity_days integer,
  redeemable_channels public.redemption_channel[] not null default '{counter,pickup}',
  is_active boolean not null default false,
  sort_order integer not null default 0,
  archived_at timestamp with time zone,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint offers_title_not_blank check (btrim(title) <> ''),
  constraint offers_window_order check (starts_at is null or ends_at is null or ends_at > starts_at),
  constraint offers_per_user_limit_positive check (per_user_limit >= 1),
  constraint offers_total_cap_positive check (total_cap is null or total_cap >= 1),
  constraint offers_total_cap_not_below_claimed check (total_cap is null or total_cap >= claimed_count),
  constraint offers_claimed_count_non_negative check (claimed_count >= 0),
  constraint offers_min_spend_cents_non_negative check (min_spend_cents >= 0),
  constraint offers_claim_validity_days_range check (claim_validity_days is null or claim_validity_days between 1 and 365),
  constraint offers_redeemable_channels_not_empty check (cardinality(redeemable_channels) >= 1)
);

-- The live list in display order (the time window is checked by the policy).
create index idx_offers_sort_order_live on public.offers (sort_order, created_at)
  where is_active and archived_at is null;

comment on table public.offers is
  'Offers members claim and redeem (DATA-05). config is validated per offer_type; offer_type and config are locked once claimed_count > 0.';
comment on column public.offers.config is
  'Per-type JSON, validated by private.offer_config_errors: percent_off {percent, max_discount_cents?}, amount_off {amount_cents}, free_item {menu_item_id}, bogo {buy_menu_item_id|buy_category_id, get_menu_item_id|get_category_id}, bonus_points {flat_points|multiplier}';
comment on column public.offers.audience_params is
  'Per-audience JSON: new_members and inactive take {"days": n}; all and birthday_month take {}';
comment on column public.offers.min_spend_cents is 'Minimum order subtotal in integer cents (CAD) to redeem; 0 = none';
comment on column public.offers.per_user_limit is 'Claims per member, voided claims excluded; at least 1';
comment on column public.offers.total_cap is 'Claims across all members; NULL = no cap. Never below claimed_count';
comment on column public.offers.claimed_count is
  'Claims made, counted once each by the offer_claims trigger; nothing decrements it yet (voiding is OFFR work). Clients cannot write it';
comment on column public.offers.claim_validity_days is
  'Days a claim stays redeemable after it is claimed; NULL = until ends_at (or no expiry when ends_at is NULL)';
comment on column public.offers.archived_at is 'Soft delete: archived offers leave the public list';

-- Rules trigger ------------------------------------------------------------------
-- SECURITY DEFINER because the validators live in private, which API roles cannot reach,
-- and the existence checks must see archived menu rows that RLS hides.
create or replace function private.enforce_offer_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_config_errors text[] := array[]::text[];
  v_audience_errors text[];
  v_field text;
  v_id uuid;
  v_found boolean;
begin
  if tg_op = 'UPDATE' then
    if old.claimed_count > 0
       and (new.offer_type is distinct from old.offer_type or new.config is distinct from old.config) then
      raise exception using
        errcode = '55000',
        message = 'offers_material_locked: this offer has claims, so offer_type and config cannot change. Duplicate the offer and archive this one instead',
        detail = 'offers_material_locked',
        table = 'offers',
        schema = 'public';
    end if;

    if (to_jsonb(new) - 'claimed_count' - 'updated_at') is distinct from (to_jsonb(old) - 'claimed_count' - 'updated_at') then
      new.updated_at := now();
    end if;

    if new.offer_type is not distinct from old.offer_type
       and new.config is not distinct from old.config
       and new.audience is not distinct from old.audience
       and new.audience_params is not distinct from old.audience_params then
      return new;
    end if;
  else
    new.claimed_count := 0;
  end if;

  v_config_errors := private.offer_config_errors(new.offer_type, new.config);

  -- Referenced menu items and categories must exist and not be archived. Only the fields
  -- this offer_type allows are looked up (an unknown key is already reported), and only
  -- when the field is a well-formed UUID.
  foreach v_field in array (case new.offer_type
      when 'free_item' then array['menu_item_id']
      when 'bogo' then array['buy_menu_item_id', 'buy_category_id', 'get_menu_item_id', 'get_category_id']
      else array[]::text[]
    end) loop
    -- Nested IFs so the uuid cast only runs on a value the validator accepted.
    if private.offer_json_has(new.config, v_field)
       and not (('offer_config.' || v_field || '.invalid_type') = any (v_config_errors)) then
      v_id := (new.config ->> v_field)::uuid;
      if v_field like '%category_id' then
        v_found := exists (
          select 1 from public.menu_categories c where c.id = v_id and c.archived_at is null);
      else
        v_found := exists (
          select 1 from public.menu_items m where m.id = v_id and m.archived_at is null);
      end if;
      if not v_found then
        v_config_errors := v_config_errors || ('offer_config.' || v_field || '.not_found');
      end if;
    end if;
  end loop;

  v_config_errors := private.offer_sorted_keys(v_config_errors);
  if cardinality(v_config_errors) > 0 then
    raise exception using
      errcode = '23514',
      message = 'offers_config_invalid: ' || array_to_string(v_config_errors, ', '),
      detail = array_to_string(v_config_errors, ','),
      constraint = 'offers_config_invalid',
      table = 'offers',
      schema = 'public';
  end if;

  v_audience_errors := private.offer_audience_params_errors(new.audience, new.audience_params);
  if cardinality(v_audience_errors) > 0 then
    raise exception using
      errcode = '23514',
      message = 'offers_audience_params_invalid: ' || array_to_string(v_audience_errors, ', '),
      detail = array_to_string(v_audience_errors, ','),
      constraint = 'offers_audience_params_invalid',
      table = 'offers',
      schema = 'public';
  end if;

  return new;
end
$$;

comment on function private.enforce_offer_rules() is
  'DATA-05: offers BEFORE INSERT OR UPDATE trigger: material-field lock, config and audience_params validation, claimed_count start and updated_at.';

revoke execute on function private.enforce_offer_rules() from public, anon, authenticated, service_role;

create trigger offers_enforce_rules
  before insert or update on public.offers
  for each row execute function private.enforce_offer_rules();

-- RLS ------------------------------------------------------------------------------
alter table public.offers enable row level security;

create policy "Anyone can view live offers"
  on public.offers
  for select
  to anon, authenticated
  using (
    is_active
    and archived_at is null
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at > now())
  );

create policy "Staff can view all offers"
  on public.offers
  for select
  to authenticated
  using ((select public.is_staff()));

create policy "Admins can insert offers"
  on public.offers
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy "Admins can update offers"
  on public.offers
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Grants: reads for every API role; admin writes through the editable columns only.
revoke all on public.offers from anon, authenticated, service_role;
grant select on public.offers to anon, authenticated, service_role;
grant insert (
  title, description, terms, image_path, offer_type, config, min_spend_cents, starts_at,
  ends_at, audience, audience_params, per_user_limit, total_cap, claim_validity_days,
  redeemable_channels, is_active, sort_order, archived_at
) on public.offers to authenticated;
grant update (
  title, description, terms, image_path, offer_type, config, min_spend_cents, starts_at,
  ends_at, audience, audience_params, per_user_limit, total_cap, claim_validity_days,
  redeemable_channels, is_active, sort_order, archived_at
) on public.offers to authenticated;
