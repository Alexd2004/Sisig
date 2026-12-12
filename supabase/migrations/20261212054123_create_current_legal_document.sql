-- DATA-10: current legal document lookup.
-- One concern: public.current_legal_document(type, locale, at).
--
-- Returns the published version of a document type and locale that is in effect at p_at
-- (default now()): the one with the latest effective_at <= p_at, the highest version on a
-- tie. Publishing a new version therefore makes it current from its effective_at onward.
-- It runs as the caller (security invoker), so RLS applies: anon and customers only see
-- versions already in effect, so for them a future p_at still returns today's version.
-- When nothing matches it returns a row of NULLs (check id is null).
--
-- Forward-only: no existing migration is edited.

create or replace function public.current_legal_document(
  p_doc_type public.legal_document_type,
  p_locale text,
  p_at timestamp with time zone default now()
)
returns public.legal_documents
language sql
stable
strict
set search_path = ''
as $$
  select d.*
  from public.legal_documents d
  where d.doc_type = p_doc_type
    and d.locale = p_locale
    and d.published_at is not null
    and d.effective_at <= p_at
  order by d.effective_at desc, d.version desc
  limit 1
$$;

comment on function public.current_legal_document(public.legal_document_type, text, timestamp with time zone) is
  'DATA-10: the published legal document version in effect at p_at (default now()) for a type and locale. Security invoker: RLS applies.';

revoke execute on function public.current_legal_document(public.legal_document_type, text, timestamp with time zone)
  from public;
grant execute on function public.current_legal_document(public.legal_document_type, text, timestamp with time zone)
  to anon, authenticated, service_role;
