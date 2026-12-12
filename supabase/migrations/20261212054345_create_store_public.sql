-- DATA-09: public store details.
-- One concern: the public.store_public view.
--
-- One row with the public fields of the ordering store, for A3 (pickup slots) and A4
-- (Contact, store info): the store_settings singleton joined to the location it points at.
-- Not shown: max_orders_per_slot (internal), the POS identifiers, and ordering_enabled and
-- uber_eats_url, whose source the apps read is public.app_config (PLAT-06).
--
-- The view runs as the caller (security_invoker = true), so RLS and grants of the underlying
-- tables apply. anon has column-level SELECT on exactly the store_settings columns used here,
-- so anon reads store settings only through these fields (DATA-09 AC2). public.locations
-- stays fully readable by anon, as DATA-18 set it up.
--
-- Forward-only: no existing migration is edited.

create view public.store_public
with (security_invoker = true)
as
select
  s.location_id,
  l.name,
  l.address,
  l.latitude,
  l.longitude,
  l.timezone,
  l.phone_e164,
  s.contact_email,
  s.social_links,
  l.hours,
  l.pickup_lead_time_minutes,
  s.pickup_slot_minutes
from public.store_settings s
left join public.locations l on l.id = s.location_id;

comment on view public.store_public is
  'DATA-09: public details of the ordering store (store_settings + locations). Runs as the caller.';

revoke all on public.store_public from anon, authenticated, service_role;
grant select on public.store_public to anon, authenticated, service_role;
