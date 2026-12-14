-- DATA-11: public image storage.
-- One concern: the storage.objects policies for the menu-images and content-images buckets.
--
-- Reading: both buckets are public (previous migration), so images are served from
-- /storage/v1/object/public/... to everyone without RLS. There is deliberately no SELECT
-- policy for anon or members: one would only let anyone list every object name through
-- the Storage and PostgREST APIs. Admins and owners get SELECT because storage-api reads
-- the row when it deletes or replaces an object.
--
-- Writing: only admins and owners (public.is_admin(), which reads the app_role JWT claim,
-- like the app_config write policies) may upload, replace or delete. Members, staff and
-- anon have no write policy, so RLS refuses them.
--
-- Path convention, enforced here so DATA-15's orphan cleanup and the @sisig/api helpers
-- can rely on it:
--   <folder>/<entity id>/<sha256 hex of the bytes>[.thumb].<webp|jpg|png>
--   menu-images:    folder items or categories
--   content-images: folder rewards, banners or pages
-- The entity id is the row's id (lowercase UUID) or a lowercase slug. The name is the
-- content hash, so a new image always gets a new URL and a cached old file is never
-- served for it. <hash>.thumb.<ext> is the pre-generated 400 px list thumbnail.
-- The same regular expression is in packages/api/src/images/image-paths.ts.
--
-- RLS is already enabled on storage.objects by Supabase; this migration does not alter
-- the table. Policy names start with "Public images:" so they stay unique when other
-- buckets (DATA-07 receipts) add policies to the same table.
--
-- Forward-only: no existing migration is edited.

create policy "Public images: admins can view"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('menu-images', 'content-images')
    and (select public.is_admin())
  );

create policy "Public images: admins can upload"
  on storage.objects for insert
  to authenticated
  with check (
    (select public.is_admin())
    and (
      (bucket_id = 'menu-images'
        and name ~ '^(items|categories)/[a-z0-9][a-z0-9-]{0,63}/[0-9a-f]{64}(\.thumb)?\.(webp|jpg|png)$')
      or (bucket_id = 'content-images'
        and name ~ '^(rewards|banners|pages)/[a-z0-9][a-z0-9-]{0,63}/[0-9a-f]{64}(\.thumb)?\.(webp|jpg|png)$')
    )
  );

create policy "Public images: admins can update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('menu-images', 'content-images')
    and (select public.is_admin())
  )
  with check (
    (select public.is_admin())
    and (
      (bucket_id = 'menu-images'
        and name ~ '^(items|categories)/[a-z0-9][a-z0-9-]{0,63}/[0-9a-f]{64}(\.thumb)?\.(webp|jpg|png)$')
      or (bucket_id = 'content-images'
        and name ~ '^(rewards|banners|pages)/[a-z0-9][a-z0-9-]{0,63}/[0-9a-f]{64}(\.thumb)?\.(webp|jpg|png)$')
    )
  );

create policy "Public images: admins can delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('menu-images', 'content-images')
    and (select public.is_admin())
  );
