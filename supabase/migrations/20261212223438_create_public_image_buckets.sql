-- DATA-11: public image storage.
-- One concern: the menu-images and content-images Storage buckets and their limits.
--
-- Menu items, categories, rewards and CMS content (banners, pages) show images that every
-- visitor may see, so both buckets are public: storage-api serves
-- /storage/v1/object/public/<bucket>/<name> without a token and without reading RLS.
-- Private receipt images are a separate, private bucket (DATA-07).
--
--   menu-images     items/<item_id>/..., categories/<category_id>/...
--   content-images  rewards/<reward_id>/..., banners/<banner_id>/..., pages/<page_id>/...
--
-- Limits (enforced by storage-api from these columns on every upload, so a request that
-- bypasses the app is rejected too): at most 2 MB (2097152 bytes) per object, and only
-- image/jpeg, image/png and image/webp.
--
-- Why a migration and not [storage.buckets.*] in supabase/config.toml: the CLI creates
-- config.toml buckets only on the local stack (at `supabase start` / `db reset`, through
-- storage-api), so they would never reach the hosted projects. A migration creates the
-- same buckets everywhere it is applied. `on conflict do update` keeps it safe on a
-- project where someone already created a bucket with the same id in the dashboard: the
-- public flag and the limits are reset to the values below.
--
-- Who may write is set by the storage.objects policies in the next migration.
--
-- Forward-only: no existing migration is edited.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('menu-images', 'menu-images', true, 2097152,
   array['image/jpeg', 'image/png', 'image/webp']),
  ('content-images', 'content-images', true, 2097152,
   array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
