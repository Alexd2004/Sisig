-- DATA-10: CMS content, static pages.
-- One concern: the public.pages table and its policies.
--
-- Simple content pages addressed by slug (about, contact, kurt, ...), one row per slug and
-- locale. The kurt page is only a slug until the client defines its content. body_md is
-- Markdown only (same rule as faq_items.answer_md).
-- hero_image_path is a path as text: the storage buckets arrive with DATA-11, which decides
-- the bucket and path layout. Nothing checks the path yet.
--
-- Anyone reads published rows; admins see drafts and write (public.is_admin()).
-- No existing data is touched.
--
-- Forward-only: no existing migration is edited.

create table public.pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  locale text not null default 'en-CA',
  title text not null,
  body_md text not null default '',
  hero_image_path text,
  is_published boolean not null default false,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint pages_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 64),
  constraint pages_locale_valid check (locale in ('en-CA', 'fr-CA')),
  constraint pages_body_md_markdown_only
    check (body_md !~ '<[A-Za-z!/?]' and body_md !~* '\][(:]\s*<?\s*(javascript|vbscript|data|file):'),
  constraint pages_slug_locale_key unique (slug, locale)
);

comment on table public.pages is
  'Static content pages by slug and locale (DATA-10). Anyone reads published rows; admins see drafts and write.';
comment on column public.pages.slug is 'Lowercase kebab-case, unique per locale (about, contact, kurt, ...).';
comment on column public.pages.body_md is 'Markdown only; raw HTML and common javascript:/vbscript:/data:/file: link forms are rejected. The renderer link allow-list is the real control.';
comment on column public.pages.hero_image_path is
  'Storage path of the hero image. The buckets come with DATA-11; not validated yet.';
comment on column public.pages.updated_at is
  'Not maintained by a trigger: set it to now() in the same UPDATE.';

alter table public.pages enable row level security;

create policy "Anyone can view published pages"
  on public.pages
  for select
  to anon, authenticated
  using (is_published);

create policy "Admins can view all pages"
  on public.pages
  for select
  to authenticated
  using ((select public.is_admin()));

create policy "Admins can insert pages"
  on public.pages
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy "Admins can update pages"
  on public.pages
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins can delete pages"
  on public.pages
  for delete
  to authenticated
  using ((select public.is_admin()));

revoke all on public.pages from anon, authenticated, service_role;
grant select on public.pages to anon, authenticated, service_role;
grant insert, update, delete on public.pages to authenticated;
