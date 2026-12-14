-- DATA-09: the favourites query.
-- One concern: the public.list_favourites() function.
--
-- Returns the caller's favourites, newest first, leaving out archived items and items whose
-- category is hidden or archived (the same filter as public.menu_public), so a member never
-- sees an item that is no longer on the menu (DATA-09 AC3). Sold-out items stay in the list;
-- the app shows them as sold out from menu_public. The filters are explicit so the result
-- does not depend on the caller's menu policies (staff can see archived items).
--
-- SECURITY INVOKER: RLS on favourites applies as well.
--
-- Forward-only: no existing migration is edited.

create or replace function public.list_favourites()
returns table (menu_item_id uuid, created_at timestamp with time zone)
language sql
stable
security invoker
set search_path = ''
as $$
  select f.menu_item_id, f.created_at
  from public.favourites f
  join public.menu_items i on i.id = f.menu_item_id
  join public.menu_categories c on c.id = i.category_id
  where f.user_id = (select auth.uid())
    and i.archived_at is null
    and c.archived_at is null
    and c.is_visible
  order by f.created_at desc, f.menu_item_id;
$$;

comment on function public.list_favourites() is
  'DATA-09: the caller''s favourite menu item ids, newest first, without archived items or hidden/archived categories.';

revoke execute on function public.list_favourites() from public, anon;
grant execute on function public.list_favourites() to authenticated, service_role;
