-- DATA-09: store settings singleton.
-- One concern: the public.store_settings table, its baseline row, policies and grants.
--
-- DATA-09 lists the store's operational settings. Most already exist and are not duplicated:
--   - public.locations (DATA-18): name, address, timezone, phone_e164, hours (weekly hours,
--     several ranges per weekday), pickup_lead_time_minutes, uber_eats_url, ordering_enabled.
--   - public.app_config (PLAT-06): ordering_enabled, uber_eats_url,
--     min_supported_version_ios / min_supported_version_android (the forced-update hook).
-- This table holds only what is missing: contact email, social links, pickup slot length and
-- the per-slot order cap, plus location_id, the store the app orders from (the store whose
-- hours public.is_store_open reads). Per-location settings with a chain fallback stay
-- deferred to DATA-18 AC5; when they arrive these columns become the chain default.
--
-- The timezone stays on locations (default America/Edmonton). The ticket's America/Toronto
-- default is pending Q-A2-01 and is not changed here.
--
-- Singleton: id is always 1 (check), the row is inserted here, and no API role may INSERT or
-- DELETE. When exactly one location exists (hosted dev), the row is linked to it; otherwise
-- location_id starts NULL and supabase/seed.sql or an admin sets it.
--
-- Access: anon may SELECT only the columns that public.store_public shows (column grants), so
-- anon reads store settings through that view. Signed-in users (members, staff and admins)
-- may read every column, max_orders_per_slot included: the column grants only limit anon, and
-- a column added later is readable by signed-in users unless its migration says otherwise.
-- Only admins (public.is_admin(), read from the JWT) may UPDATE, as with app_config.
--
-- Forward-only: no existing migration is edited.

create table public.store_settings (
  id smallint primary key default 1,
  location_id uuid references public.locations(id) on delete restrict,
  contact_email text,
  social_links jsonb not null default '{}',
  pickup_slot_minutes integer not null default 15,
  max_orders_per_slot integer,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint store_settings_id_singleton check (id = 1),
  constraint store_settings_contact_email_format
    check (
      contact_email is null
      or (char_length(contact_email) <= 254
          and contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
    ),
  constraint store_settings_social_links_valid
    check (
      jsonb_typeof(social_links) = 'object'
      and not jsonb_path_exists(social_links, '$.* ? (@.type() != "string" || !(@ starts with "https://"))')
    ),
  constraint store_settings_pickup_slot_minutes_range
    check (pickup_slot_minutes between 5 and 240),
  constraint store_settings_max_orders_per_slot_positive
    check (max_orders_per_slot is null or max_orders_per_slot > 0)
);

comment on table public.store_settings is
  'Store settings singleton (DATA-09, id = 1). Holds only settings that locations (DATA-18) and app_config (PLAT-06) do not. Read publicly through store_public.';
comment on column public.store_settings.location_id is
  'The store the app orders from; public.is_store_open reads its hours and closures. NULL means no store is set (the store counts as closed). Per-location settings with a chain fallback are deferred (DATA-18 AC5).';
comment on column public.store_settings.social_links is
  'Object of network name to https URL, for example {"instagram":"https://instagram.com/..."}.';
comment on column public.store_settings.pickup_slot_minutes is
  'Length of one pickup slot in minutes (A3 slot picker). The lead time is locations.pickup_lead_time_minutes.';
comment on column public.store_settings.max_orders_per_slot is
  'Most orders accepted per pickup slot; NULL means no cap (owner to confirm).';
comment on column public.store_settings.updated_at is
  'Not maintained by a trigger: set it to now() in the same UPDATE.';

-- Baseline row: every environment needs exactly one.
insert into public.store_settings (id, location_id)
values (
  1,
  case when (select count(*) from public.locations) = 1
    then (select l.id from public.locations l)
  end
);

-- RLS: everyone may read (anon is limited by column grants); only admins may update.
alter table public.store_settings enable row level security;

create policy "Anyone can view store settings"
  on public.store_settings
  for select
  to anon, authenticated
  using (true);

create policy "Admins can update store settings"
  on public.store_settings
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

revoke all on public.store_settings from anon, authenticated, service_role;
grant select (location_id, contact_email, social_links, pickup_slot_minutes)
  on public.store_settings to anon;
grant select on public.store_settings to authenticated, service_role;
grant update (location_id, contact_email, social_links, pickup_slot_minutes, max_orders_per_slot, updated_at)
  on public.store_settings to authenticated;
