-- DATA-10: CMS content, versioned legal documents.
-- One concern: the public.legal_document_type enum, the public.legal_documents table, its
-- immutability trigger and its policies.
--
-- Each row is one version of one document type in one locale. A row is a draft while
-- published_at is NULL: admins may edit or delete it. Publishing (setting published_at)
-- stamps the server time and freezes the row: from then on every UPDATE or DELETE is
-- refused with 23001, for every role including postgres (normal DML; a superuser can still
-- disable triggers).
-- Publishing has two extra guards in the trigger, because a published row can never be
-- removed:
--   * effective_at cannot be before the transaction's now() (23514), so a new version
--     cannot rewrite which version was in effect at an earlier time. To publish
--     immediately, send a time slightly in the future (client clocks trail the server).
--   * Through the API (current_user = authenticated), the caller must be admin or owner in
--     public.user_roles (42501). The RLS policies read the JWT, which can be stale for one
--     token lifetime; drafts accept that risk, publishing does not.
-- A scheduled version published by mistake cannot be withdrawn: publish a higher version
-- with the same effective_at instead (on a tie the higher version is current). A change to a published document
-- is a new row with the next version number, optionally pointing at the version it replaces
-- through supersedes_id. effective_at is when a version takes effect;
-- public.current_legal_document(type, locale, at) returns the version in effect.
--
-- Visibility: anon and customers see only published versions already in effect
-- (effective_at <= now()). Admins also see drafts and scheduled versions.
-- body_md is Markdown only (same rule as faq_items.answer_md).
-- No existing data is touched.
--
-- Forward-only: no existing migration is edited.

create type public.legal_document_type as enum (
  'privacy_policy',
  'terms_of_service',
  'loyalty_terms',
  'contest_rules'
);

create table public.legal_documents (
  id uuid primary key default gen_random_uuid(),
  doc_type public.legal_document_type not null,
  locale text not null default 'en-CA',
  version integer not null,
  body_md text not null,
  effective_at timestamp with time zone,
  published_at timestamp with time zone,
  supersedes_id uuid references public.legal_documents(id) on delete restrict,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint legal_documents_locale_valid check (locale in ('en-CA', 'fr-CA')),
  constraint legal_documents_version_positive check (version > 0),
  constraint legal_documents_body_md_markdown_only
    check (body_md !~ '<[A-Za-z!/?]' and body_md !~* '\][(:]\s*<?\s*(javascript|vbscript|data|file):'),
  constraint legal_documents_published_requires_effective_at
    check (published_at is null or effective_at is not null),
  constraint legal_documents_supersedes_not_self check (supersedes_id <> id),
  constraint legal_documents_doc_type_locale_version_key unique (doc_type, locale, version)
);

-- current_legal_document: latest published version in effect per type and locale.
create index idx_legal_documents_doc_type_locale_effective_at
  on public.legal_documents (doc_type, locale, effective_at desc)
  where published_at is not null;

-- Followed by the supersedes_id foreign key check when a version is deleted.
create index idx_legal_documents_supersedes_id on public.legal_documents (supersedes_id);

comment on table public.legal_documents is
  'Versioned legal documents (DATA-10). Drafts (published_at NULL) are editable; published versions are immutable. A new version is a new row.';
comment on column public.legal_documents.version is
  'Version number, unique per (doc_type, locale). Increment it for each new version.';
comment on column public.legal_documents.effective_at is
  'When this version takes effect. Required to publish. Schedule a version by publishing it with a future effective_at.';
comment on column public.legal_documents.published_at is
  'NULL = draft. Set it (to any value) to publish: the trigger stamps now(), and the row is immutable from then on.';
comment on column public.legal_documents.supersedes_id is 'The version this one replaces, if any.';
comment on column public.legal_documents.body_md is 'Markdown only; raw HTML and common javascript:/vbscript:/data:/file: link forms are rejected. The renderer link allow-list is the real control.';

create or replace function private.enforce_legal_documents_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.published_at is not null then
    raise exception 'legal_documents is immutable once published: % is not allowed', tg_op
      using errcode = '23001';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  -- Publishing: an insert as published, or a draft becoming published.
  if new.published_at is not null then
    if current_user = 'authenticated' and not exists (
      select 1
        from public.user_roles r
       where r.user_id = auth.uid()
         and r.role in ('admin', 'owner')
    ) then
      raise exception 'Only admins can publish legal documents' using errcode = '42501';
    end if;

    if new.effective_at < now() then
      raise exception 'legal_documents effective_at cannot be in the past when publishing'
        using errcode = '23514';
    end if;

    -- Record the server time, so a client cannot backdate publication.
    new.published_at := now();
  end if;

  return new;
end
$$;

comment on function private.enforce_legal_documents_immutable() is
  'DATA-10: on publish, re-checks the admin role (API callers), refuses a past effective_at and stamps published_at; refuses UPDATE or DELETE of a published legal_documents row (23001).';

revoke execute on function private.enforce_legal_documents_immutable()
  from public, anon, authenticated, service_role;

create trigger legal_documents_immutable_when_published
  before insert or update or delete on public.legal_documents
  for each row execute function private.enforce_legal_documents_immutable();

alter table public.legal_documents enable row level security;

create policy "Anyone can view legal documents in effect"
  on public.legal_documents
  for select
  to anon, authenticated
  using (published_at is not null and effective_at <= now());

create policy "Admins can view all legal documents"
  on public.legal_documents
  for select
  to authenticated
  using ((select public.is_admin()));

create policy "Admins can insert legal documents"
  on public.legal_documents
  for insert
  to authenticated
  with check ((select public.is_admin()));

create policy "Admins can update legal documents"
  on public.legal_documents
  for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins can delete legal documents"
  on public.legal_documents
  for delete
  to authenticated
  using ((select public.is_admin()));

-- revoke all also removes TRUNCATE, which would skip the row trigger.
revoke all on public.legal_documents from anon, authenticated, service_role;
grant select on public.legal_documents to anon, authenticated, service_role;
grant insert, update, delete on public.legal_documents to authenticated;
