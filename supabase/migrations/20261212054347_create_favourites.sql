-- DATA-09: member favourites.
-- One concern: the public.favourites table, its policies and grants.
--
-- A member's favourite menu items (chain-wide menu, DATA-03). One row per (user, item): the
-- primary key makes a repeated add idempotent with INSERT ... ON CONFLICT DO NOTHING
-- (supabase-js: upsert(row, { onConflict: 'user_id,menu_item_id', ignoreDuplicates: true })).
-- Archived items keep their rows, so un-archiving an item brings its favourites back;
-- public.list_favourites (next migration) leaves archived items out.
--
-- Members read, add and remove only their own rows, writing the table directly. Staff and
-- admins get no policy: favourites are personal data and no admin screen needs them. Later
-- popularity reports go through a SECURITY DEFINER RPC or service_role.
--
-- Member data: favourites belong only to the member, so they are deleted with the profile
-- (on delete cascade). The primary key starts with user_id, so that delete uses it.
--
-- Forward-only: no existing migration is edited.

create table public.favourites (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  created_at timestamp with time zone not null default now(),
  primary key (user_id, menu_item_id)
);

comment on table public.favourites is
  'Member favourite menu items (DATA-09). Members manage their own rows; list them with public.list_favourites().';

create index idx_favourites_menu_item_id on public.favourites (menu_item_id);

-- RLS: own rows only.
alter table public.favourites enable row level security;

create policy "Members can view their own favourites"
  on public.favourites
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Members can add their own favourites"
  on public.favourites
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Members can remove their own favourites"
  on public.favourites
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.favourites from anon, authenticated, service_role;
grant select, insert, delete on public.favourites to authenticated;
grant select on public.favourites to service_role;
