-- LOY-02: live balance updates.
-- One concern: add public.point_balances to the supabase_realtime publication.
--
-- The app subscribes to its own point_balances row (packages/api subscribePointBalance) so
-- the displayed balance updates within seconds of a counter award, with a refetch on app
-- foreground as the fallback. Realtime checks the table's RLS for INSERT and UPDATE
-- events, so a member receives changes to their own row only (staff may read every row).
-- DELETE events are neither RLS-checked nor filterable in Realtime and carry the primary
-- key, which here is the member's user_id. A balance row is deleted only when its member is
-- deleted (AUTH-05), so a subscriber that asks for DELETE events could learn the id of a
-- deleted account. The app subscribes to INSERT and UPDATE only; moving to a private
-- broadcast channel is a follow-up for AUTH-05.
--
-- The publication is created by Supabase's Postgres image. The table is added only if it is
-- not already published (someone may have switched it on in the dashboard), so the
-- migration can be applied again safely. If the publication does not exist the migration
-- fails loudly.
--
-- Forward-only: no existing migration is edited.

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_publication_tables t
    where t.pubname = 'supabase_realtime'
      and t.schemaname = 'public'
      and t.tablename = 'point_balances'
  ) then
    alter publication supabase_realtime add table public.point_balances;
  end if;
end
$$;
