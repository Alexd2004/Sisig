-- DATA-09: validate the shape of locations.hours.
-- One concern: the locations_hours_valid check constraint.
--
-- public.is_store_open and public.next_open_at (DATA-09) read locations.hours, so a malformed
-- value must be rejected when it is written. The check calls
-- private.is_valid_weekly_hours (previous migration).
--
-- Data impact: none. The check is added NOT VALID (supabase/CONVENTIONS.md), so existing rows
-- are not checked; new and updated rows are. The hosted dev placeholder row was written by
-- hand. Audit it with
--   select id from public.locations where not private.is_valid_weekly_hours(hours);
-- and a later migration runs VALIDATE CONSTRAINT once that returns no rows.
--
-- Forward-only: no existing migration is edited.

alter table public.locations
  add constraint locations_hours_valid
  check (private.is_valid_weekly_hours(hours)) not valid;

comment on column public.locations.hours is
  'Opening hours in the store''s time zone: {"mon":[{"open":"HH:MM","close":"HH:MM"}],...}. A missing day is closed; a range with close < open runs past midnight into the next day. Checked by locations_hours_valid (DATA-09).';
