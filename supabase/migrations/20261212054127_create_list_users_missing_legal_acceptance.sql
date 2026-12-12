-- DATA-10: who still has to accept the current version of a legal document.
-- One concern: public.list_users_missing_legal_acceptance(type, at).
--
-- For every profile, the required version is the current one (public.current_legal_document)
-- in the member's profile locale, or the current en-CA version when that locale has none.
-- Returns the members with no legal_acceptances row for that exact version. The default
-- type is terms_of_service (the re-acceptance case in DATA-10); p_at defaults to now().
-- Returns nothing when no version is published for the type.
--
-- Admin-only. The result lists member ids, so the function re-checks the caller's role in
-- public.user_roles rather than the JWT (a demoted admin is refused at once) and raises
-- 42501 otherwise. It is SECURITY DEFINER to read every profile and acceptance, and returns
-- ids only, no contact details.
--
-- Forward-only: no existing migration is edited.

create or replace function public.list_users_missing_legal_acceptance(
  p_doc_type public.legal_document_type default 'terms_of_service',
  p_at timestamp with time zone default now()
)
returns table (user_id uuid, locale text, legal_document_id uuid, version integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
      from public.user_roles r
     where r.user_id = auth.uid()
       and r.role in ('admin', 'owner')
  ) then
    raise exception 'Only admins can list missing legal acceptances' using errcode = '42501';
  end if;

  return query
  with required as (
    select l.locale as req_locale,
           coalesce(
             (public.current_legal_document(p_doc_type, l.locale, p_at)).id,
             (public.current_legal_document(p_doc_type, 'en-CA', p_at)).id
           ) as doc_id
      from (values ('en-CA'), ('fr-CA')) as l(locale)
  )
  select p.id, p.locale, d.id, d.version
    from public.profiles p
    join required q on q.req_locale = p.locale
    join public.legal_documents d on d.id = q.doc_id
   where not exists (
     select 1
       from public.legal_acceptances a
      where a.user_id = p.id
        and a.legal_document_id = d.id
   )
   order by p.id;
end
$$;

comment on function public.list_users_missing_legal_acceptance(public.legal_document_type, timestamp with time zone) is
  'DATA-10: admin-only. Members who have not accepted the current version (profile locale, else en-CA) of a legal document type at p_at.';

revoke execute on function public.list_users_missing_legal_acceptance(public.legal_document_type, timestamp with time zone)
  from public, anon, authenticated, service_role;
grant execute on function public.list_users_missing_legal_acceptance(public.legal_document_type, timestamp with time zone)
  to authenticated;
