-- DATA-10: CMS content, FAQ.
-- One concern: the public.faq_items table and its policies.
--
-- FAQ entries for the More tab (MORE-04), edited by admins in the CMS (CMS-04). Answers are
-- Markdown only: raw HTML is rejected by a check so the app can render them safely. The
-- check is defence in depth; the app's renderer must still have HTML turned off.
-- The rule (repeated on every *_md column added by DATA-10): no '<' directly followed by a
-- letter, '!', '/' or '?', which covers every HTML tag, closing tag, comment and processing
-- instruction. Prose such as 'a < b' or '<3' is still allowed. Markdown autolinks
-- (<https://...>) are rejected too; authors write [text](url) instead. A second check
-- rejects Markdown links to script-capable schemes: ']' followed by '(' or ':' and then
-- javascript:, vbscript:, data: or file: (case-insensitive), which covers inline and
-- reference-style links. Encoded or escaped schemes can get past it, so this is defence in
-- depth only: the renderer must allow only https, sisig, mailto and tel links.
-- The check is inline rather than a helper in private, because a check constraint runs its
-- functions with the caller's privileges and API roles have no access to private.
--
-- Anyone (anon included) reads published rows; admins (public.is_admin(), read from the JWT
-- as for app_config) see drafts and write through the API. No existing data is touched.
--
-- Forward-only: no existing migration is edited.

create table public.faq_items (
  id uuid primary key default gen_random_uuid(),
  locale text not null default 'en-CA',
  category text not null,
  question text not null,
  answer_md text not null,
  sort_order integer not null default 0,
  is_published boolean not null default false,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint faq_items_locale_valid check (locale in ('en-CA', 'fr-CA')),
  constraint faq_items_answer_md_markdown_only
    check (answer_md !~ '<[A-Za-z!/?]' and answer_md !~* '\][(:]\s*<?\s*(javascript|vbscript|data|file):')
);

create index idx_faq_items_locale_category_sort_order
  on public.faq_items (locale, category, sort_order);

comment on table public.faq_items is
  'FAQ entries (DATA-10). Anyone reads published rows; admins see drafts and write.';
comment on column public.faq_items.answer_md is 'Markdown only; raw HTML and common javascript:/vbscript:/data:/file: link forms are rejected. The renderer link allow-list is the real control.';
comment on column public.faq_items.updated_at is
  'Not maintained by a trigger: set it to now() in the same UPDATE.';

alter table public.faq_items enable row level security;

create policy "Anyone can view published FAQ items"
  on public.faq_items
  for select
  to anon, authenticated
  using (is_published);

create policy "Admins can view all FAQ items"
  on public.faq_items
  for select
  to authenticated
  using ((select public.is_admin()));

create policy "Admins can insert FAQ items"
  on public.faq_items
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy "Admins can update FAQ items"
  on public.faq_items
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins can delete FAQ items"
  on public.faq_items
  for delete
  to authenticated
  using ((select public.is_admin()));

revoke all on public.faq_items from anon, authenticated, service_role;
grant select on public.faq_items to anon, authenticated, service_role;
grant insert, update, delete on public.faq_items to authenticated;
