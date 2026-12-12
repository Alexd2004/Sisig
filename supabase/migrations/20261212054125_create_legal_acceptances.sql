-- DATA-10: legal acceptances.
-- One concern: the public.legal_acceptances table and its policies.
--
-- One row per member per accepted legal_documents version: the exact version accepted, when,
-- and from which app version. AUTH-01 writes it at sign-up, and the app writes it again when
-- a new terms_of_service version needs re-acceptance (find who still has to with
-- public.list_users_missing_legal_acceptance).
--
-- Members insert their own rows directly. The insert policy requires user_id = auth.uid()
-- and a published legal_documents row the caller can see (for members: published and in
-- effect; admins can also accept a scheduled version, never a draft). The column-level grant leaves out id and accepted_at,
-- so accepted_at is always the server time. Members read their own rows, admins read all.
-- No role may update or delete a row through the API: an acceptance is a record.
-- Accepting the same version twice fails with 23505
-- (legal_acceptances_user_id_legal_document_id_key); clients treat that as already accepted.
--
-- Only signed-in members write it (no service_role INSERT). AUTH-01 must record the
-- acceptance once the member has a session; a server-side writer (Edge Function, or before
-- email confirmation) needs a new migration. app_version must be plain x.y.z (send
-- Application.nativeApplicationVersion, not a build suffix).
--
-- user_id cascades on profile deletion: the record is member-only data (supabase/CONVENTIONS.md,
-- Member data and deletion). Whether consent records must outlive the account (then:
-- set null) is an open owner/legal decision. legal_document_id restricts, and published versions cannot be
-- deleted anyway. No existing data is touched.
--
-- Forward-only: no existing migration is edited.

create table public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  legal_document_id uuid not null references public.legal_documents(id) on delete restrict,
  accepted_at timestamp with time zone not null default now(),
  app_version text,
  constraint legal_acceptances_user_id_legal_document_id_key unique (user_id, legal_document_id),
  constraint legal_acceptances_app_version_format
    check (app_version is null or app_version ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$')
);

-- The unique constraint's index leads with user_id and covers the profile-deletion cascade.
-- This one serves the missing-acceptance query and the legal_documents foreign key check.
create index idx_legal_acceptances_legal_document_id on public.legal_acceptances (legal_document_id);

comment on table public.legal_acceptances is
  'Which legal_documents version each member accepted, and when (DATA-10). Members insert and read their own rows; no updates or deletes through the API.';
comment on column public.legal_acceptances.accepted_at is 'Server time of the acceptance; clients cannot set it.';
comment on column public.legal_acceptances.app_version is 'App version (x.y.z) the member accepted from, if known.';

alter table public.legal_acceptances enable row level security;

create policy "Members can view their own legal acceptances"
  on public.legal_acceptances
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Admins can view all legal acceptances"
  on public.legal_acceptances
  for select
  to authenticated
  using ((select public.is_admin()));

create policy "Members can accept published legal documents"
  on public.legal_acceptances
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
        from public.legal_documents d
       where d.id = legal_acceptances.legal_document_id
         and d.published_at is not null
    )
  );

revoke all on public.legal_acceptances from anon, authenticated, service_role;
grant select on public.legal_acceptances to authenticated, service_role;
grant insert (user_id, legal_document_id, app_version) on public.legal_acceptances to authenticated;
