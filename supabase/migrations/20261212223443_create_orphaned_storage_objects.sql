-- DATA-11: public image storage.
-- One concern: public.orphaned_storage_objects(), the list of unreferenced images.
--
-- Object names are content hashes: replacing an image uploads a new object and points
-- the row at it, so the old object stays in the bucket. This function lists the
-- objects in menu-images and content-images that no row references any more, for the
-- DATA-15 cleanup job, which deletes them through the Storage API (deleting rows from
-- storage.objects with SQL would leave the files behind).
--
-- Referenced means: some row's image column holds '<bucket>/<object name>'. Rows count
-- whether they are archived, inactive or sold out, because those can be restored. The
-- pre-generated thumbnail '<hash>.thumb.<ext>' of a referenced image is referenced too.
-- Columns checked today:
--   public.menu_items.image_path, public.menu_categories.image_path, public.rewards.image_path
-- public.products.image_url is a legacy full URL, not a bucket path, and is ignored.
-- DATA-10 (PR #28) adds public.pages.hero_image_path and public.home_banners.image_path.
-- Whichever of DATA-10 and DATA-11 merges second adds a migration that re-creates this
-- function with those columns; the pgTAP drift test in 18_image_storage.sql fails until
-- every public *image_path column is read here.
--
-- p_older_than is a grace period: an object written (created, or re-uploaded by
-- uploadImage(), which upserts) less than that long ago is not reported, because the
-- admin may not have saved the row that points at it yet. The cleanup job should still
-- check that an object is still returned by this function right before it removes it.
--
-- SECURITY DEFINER so RLS never hides a referencing row (which would turn a live image
-- into an "orphan"). Only service_role may execute it: the cleanup job is its only caller.
--
-- Forward-only: no existing migration is edited.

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
