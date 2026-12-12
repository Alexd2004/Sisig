-- DATA-10: CMS content, home banners.
-- One concern: the public.home_banners table and its policies.
--
-- Promotional banners on the Home tab (HOME-01). A banner is shown while it is published and
-- inside its window: starts_at <= now() < ends_at (ends_at NULL = no end).
-- image_path is a path as text: the storage buckets arrive with DATA-11.
--
-- deep_link is where the banner's call to action goes. It must match one of these patterns,
-- so the CMS cannot point a banner at an arbitrary site or an unknown screen:
--   sisig://rewards                   the Rewards tab
--   sisig://item/<uuid>               a menu item (app/item/[id])
--   sisig://offers/<uuid>             an offer (the route arrives with the offers screens)
--   https://ubereats.com/...          the Uber Eats store page (www. optional)
-- UUIDs are lowercase, as uuid::text prints them. The https host must be followed by '/' or
-- the end of the link, so ubereats.com.example or ubereats.com@example are rejected; query
-- strings and fragments are rejected too. Adding a route or a host takes a new migration.
-- cta_label and deep_link are both set or both NULL (a banner without a button).
--
-- Anyone reads live banners; admins see drafts and scheduled or expired ones and write
-- (public.is_admin()). No existing data is touched.
--
-- Forward-only: no existing migration is edited.

create table public.home_banners (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subtitle text,
  image_path text,
  cta_label text,
  deep_link text,
  starts_at timestamp with time zone not null default now(),
  ends_at timestamp with time zone,
  sort_order integer not null default 0,
  is_published boolean not null default false,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint home_banners_window_order check (ends_at is null or starts_at < ends_at),
  constraint home_banners_cta_complete check ((cta_label is null) = (deep_link is null)),
  constraint home_banners_deep_link_allowed check (
    deep_link is null
    or deep_link ~ (
      '^(sisig://rewards'
      || '|sisig://(item|offers)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
      || '|https://(www\.)?ubereats\.com(/[A-Za-z0-9._~%/-]*)?'
      || ')$'
    )
  )
);

comment on table public.home_banners is
  'Home tab banners (DATA-10). Anyone reads published banners inside their window; admins see all and write.';
comment on column public.home_banners.image_path is
  'Storage path of the banner image. The buckets come with DATA-11; not validated yet.';
comment on column public.home_banners.deep_link is
  'Call-to-action target: sisig://rewards, sisig://item/<uuid>, sisig://offers/<uuid> or an https://ubereats.com link.';
comment on column public.home_banners.ends_at is 'End of the window (exclusive); NULL = no end.';
comment on column public.home_banners.updated_at is
  'Not maintained by a trigger: set it to now() in the same UPDATE.';

alter table public.home_banners enable row level security;

create policy "Anyone can view live home banners"
  on public.home_banners
  for select
  to anon, authenticated
  using (is_published and starts_at <= now() and (ends_at is null or ends_at > now()));

create policy "Admins can view all home banners"
  on public.home_banners
  for select
  to authenticated
  using ((select public.is_admin()));

create policy "Admins can insert home banners"
  on public.home_banners
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy "Admins can update home banners"
  on public.home_banners
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins can delete home banners"
  on public.home_banners
  for delete
  to authenticated
  using ((select public.is_admin()));

revoke all on public.home_banners from anon, authenticated, service_role;
grant select on public.home_banners to anon, authenticated, service_role;
grant insert, update, delete on public.home_banners to authenticated;
