-- DATA-10: CMS content, verses for the loading screen.
-- One concern: the public.verses table and its policies.
--
-- Short verses shown on the loading screen (THEME-03 reads them through
-- public.random_active_verse()). The translation and its licence are still to be confirmed
-- by the client: no real text is added here or in the seed. translation_code names the
-- translation (for example a publisher's abbreviation) and licence_note records the licence
-- or permission for that translation; both are required so no row is stored without them.
-- weight makes a verse more or less likely to be picked (1 to 1000).
--
-- Anyone reads active rows; admins see inactive ones and write (public.is_admin()).
-- No existing data is touched.
--
-- Forward-only: no existing migration is edited.

create table public.verses (
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  text text not null,
  translation_code text not null,
  licence_note text not null,
  is_active boolean not null default false,
  weight integer not null default 1,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint verses_weight_range check (weight between 1 and 1000)
);

comment on table public.verses is
  'Loading-screen verses (DATA-10). Anyone reads active rows; admins see inactive ones and write. Translation and licence to be confirmed by the client.';
comment on column public.verses.reference is 'Book, chapter and verse, as displayed.';
comment on column public.verses.translation_code is 'Translation the text is taken from; TBD until the client confirms it.';
comment on column public.verses.licence_note is 'Licence or permission for the translation; TBD until confirmed.';
comment on column public.verses.weight is 'Relative pick weight for random_active_verse (1 to 1000).';
comment on column public.verses.updated_at is
  'Not maintained by a trigger: set it to now() in the same UPDATE.';

alter table public.verses enable row level security;

create policy "Anyone can view active verses"
  on public.verses
  for select
  to anon, authenticated
  using (is_active);

create policy "Admins can view all verses"
  on public.verses
  for select
  to authenticated
  using ((select public.is_admin()));

create policy "Admins can insert verses"
  on public.verses
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy "Admins can update verses"
  on public.verses
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins can delete verses"
  on public.verses
  for delete
  to authenticated
  using ((select public.is_admin()));

revoke all on public.verses from anon, authenticated, service_role;
grant select on public.verses to anon, authenticated, service_role;
grant insert, update, delete on public.verses to authenticated;
