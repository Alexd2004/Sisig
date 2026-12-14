-- DATA-05: offers.image_path is an image column, so orphaned_storage_objects() must treat
-- the images it points at as referenced (the drift test in 18_image_storage.sql checks this).
-- Re-creates the DATA-11 function with one more source. Forward-only: the DATA-11 migration
-- is not edited.

create or replace function public.orphaned_storage_objects(
  p_older_than interval default interval '24 hours'
)
returns table (
  bucket_id text,
  name text,
  size_bytes bigint,
  last_written_at timestamp with time zone
)
language sql
stable
security definer
set search_path = ''
as $$
  with referenced (path) as (
    select image_path from public.menu_items where image_path is not null
    union
    select image_path from public.menu_categories where image_path is not null
    union
    select image_path from public.rewards where image_path is not null
    union
    select image_path from public.offers where image_path is not null
    union
    select hero_image_path from public.pages where hero_image_path is not null
    union
    select image_path from public.home_banners where image_path is not null
  ),
  referenced_with_thumbnails as (
    select path from referenced
    union
    select regexp_replace(path, '\.([a-z0-9]+)$', '.thumb.\1') from referenced
  )
  select o.bucket_id, o.name, (o.metadata ->> 'size')::bigint,
         greatest(o.created_at, o.updated_at)
  from storage.objects o
  where o.bucket_id in ('menu-images', 'content-images')
    and greatest(o.created_at, o.updated_at) < now() - p_older_than
    and not exists (
      select 1 from referenced_with_thumbnails r
      where r.path = o.bucket_id || '/' || o.name
    )
  order by greatest(o.created_at, o.updated_at), o.bucket_id, o.name;
$$;

comment on function public.orphaned_storage_objects(interval) is
  'DATA-11: objects in menu-images and content-images that no image_path column references (thumbnails of referenced images count as referenced), last written more than p_older_than ago. For the DATA-15 cleanup job; service_role only.';

revoke execute on function public.orphaned_storage_objects(interval) from public, anon, authenticated;
grant execute on function public.orphaned_storage_objects(interval) to service_role;
