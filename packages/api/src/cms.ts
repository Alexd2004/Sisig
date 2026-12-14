import { queryOptions, QueryKey } from '@tanstack/react-query';
import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database } from './database.types';
import { keys } from './query-keys';
import { normalizeError } from './client';

/**
 * CMS content queries (MORE-06): static pages, the legal document in effect and FAQ items,
 * read from the DATA-10 tables (public.pages, public.legal_documents through
 * public.current_legal_document, public.faq_items). Bodies are Markdown; render them with
 * CmsContent from @sisig/ui, never as HTML.
 *
 * Rows are typed by the generated Database type and also checked with zod, which narrows
 * them (locale to the two CMS locales, effective_at to non-null for a published version)
 * and fails loudly in one place if the table and the app drift apart. A cache restored from
 * disk is not parsed again: bump the persister buster in apps/mobile if CmsDocument or
 * CmsFaqItem changes shape.
 *
 * Like appConfigQueryOptions, these are query options only: the mobile app wraps them in its
 * own useQuery (useCmsDocument / useCmsCollection in apps/mobile/src/cms/useCms.ts),
 * because a hook exported from this package resolves a different React copy.
 */

export const CMS_LOCALES = ['en-CA', 'fr-CA'] as const;
export type CmsLocale = (typeof CMS_LOCALES)[number];

export const LEGAL_DOC_TYPES = [
  'privacy_policy',
  'terms_of_service',
  'loyalty_terms',
  'contest_rules',
] as const;
export type LegalDocType = (typeof LEGAL_DOC_TYPES)[number];

/** 24 hours: CMS content rarely changes, and the app also refetches it on foreground. */
export const CMS_STALE_TIME = 24 * 60 * 60 * 1000;
/**
 * Kept in memory at least as long as the persisted cache's maxAge (24 hours in
 * apps/mobile/src/lib/query-persistence.ts). With TanStack's 5 minute default, a page the
 * reader left would be garbage collected and dropped from the disk cache, so it would not
 * be there offline.
 */
export const CMS_GC_TIME = 24 * 60 * 60 * 1000;

/** Which document to load. Pages are addressed by slug; legal documents by type. */
export type CmsDocumentRef =
  | { kind: 'page'; slug: string; locale: CmsLocale }
  | { kind: 'legal'; docType: LegalDocType; locale: CmsLocale };

/** A CMS document ready to render, with the metadata callers show or record. */
export interface CmsDocument {
  kind: CmsDocumentRef['kind'];
  id: string;
  locale: CmsLocale;
  /** Page title. null for legal documents, whose title comes from the app (doc type). */
  title: string | null;
  /** Markdown body. */
  bodyMd: string;
  /** Legal document version (for acceptances, RWD-05). null for pages. */
  version: number | null;
  /** ISO timestamp the legal version took effect. null for pages. */
  effectiveDate: string | null;
  /** ISO timestamp of the last edit. */
  updatedAt: string;
  /** Storage path of a page's hero image (DATA-11 decides the bucket). null if none. */
  heroImagePath: string | null;
}

/** One published FAQ entry. */
export interface CmsFaqItem {
  id: string;
  category: string;
  question: string;
  /** Markdown answer. */
  answerMd: string;
  sortOrder: number;
  updatedAt: string;
}

/** Which collection to load. FAQ is the only collection DATA-10 has. */
export type CmsCollectionRef = { kind: 'faq'; locale: CmsLocale };

export interface CmsCollectionItems {
  faq: CmsFaqItem[];
}

const localeSchema = z.enum(CMS_LOCALES);
const timestampSchema = z.string().min(1);

const pageRowSchema = z.object({
  id: z.string().min(1),
  locale: localeSchema,
  title: z.string(),
  body_md: z.string(),
  hero_image_path: z.string().nullable(),
  updated_at: timestampSchema,
});

const legalRowSchema = z.object({
  id: z.string().min(1),
  locale: localeSchema,
  version: z.number().int().positive(),
  body_md: z.string(),
  // Nullable in the table, but required to publish (legal_documents_published_requires_effective_at).
  effective_at: timestampSchema,
  updated_at: timestampSchema,
});

const faqRowSchema = z.object({
  id: z.string().min(1),
  category: z.string(),
  question: z.string(),
  answer_md: z.string(),
  sort_order: z.number().int(),
  updated_at: timestampSchema,
});

const PAGE_COLUMNS = 'id, locale, title, body_md, hero_image_path, updated_at';
const FAQ_COLUMNS = 'id, category, question, answer_md, sort_order, updated_at';

/** Parses a page row (exported for tests and prefetching). */
export function parsePageRow(row: unknown): CmsDocument {
  const parsed = pageRowSchema.safeParse(row);
  if (!parsed.success) {
    // Schema drift between app and DB: an AppError (UNKNOWN_ERROR) like any other failure.
    throw normalizeError(parsed.error);
  }
  const page = parsed.data;
  return {
    kind: 'page',
    id: page.id,
    locale: page.locale,
    title: page.title,
    bodyMd: page.body_md,
    version: null,
    effectiveDate: null,
    updatedAt: page.updated_at,
    heroImagePath: page.hero_image_path,
  };
}

/**
 * Parses the current_legal_document result. The function returns one composite row, and a
 * row of NULLs when no version is in effect: that becomes null.
 */
export function parseLegalRow(data: unknown): CmsDocument | null {
  const row = Array.isArray(data) ? data[0] : data;
  // The generated type says id is a string, but SQL returns a row of NULLs when no version
  // is in effect.
  if (row === null || row === undefined || (row as { id?: unknown }).id === null) {
    return null;
  }
  const parsed = legalRowSchema.safeParse(row);
  if (!parsed.success) {
    throw normalizeError(parsed.error);
  }
  const doc = parsed.data;
  return {
    kind: 'legal',
    id: doc.id,
    locale: doc.locale,
    title: null,
    bodyMd: doc.body_md,
    version: doc.version,
    effectiveDate: doc.effective_at,
    updatedAt: doc.updated_at,
    heroImagePath: null,
  };
}

/** Parses FAQ rows (exported for tests). */
export function parseFaqRows(rows: unknown): CmsFaqItem[] {
  const parsed = z.array(faqRowSchema).safeParse(rows ?? []);
  if (!parsed.success) {
    throw normalizeError(parsed.error);
  }
  return parsed.data.map((row) => ({
    id: row.id,
    category: row.category,
    question: row.question,
    answerMd: row.answer_md,
    sortOrder: row.sort_order,
    updatedAt: row.updated_at,
  }));
}

export function cmsDocumentQueryKey(ref: CmsDocumentRef): QueryKey {
  return ref.kind === 'page'
    ? keys.cms.page(ref.slug, ref.locale)
    : keys.cms.legal(ref.docType, ref.locale);
}

/**
 * Query options for one CMS document. Resolves to null when nothing is published for the
 * slug or type in that locale (there is no fallback to another locale).
 * Persisted (keys.cms is on the allowlist), so it is readable offline after the first load.
 */
export function cmsDocumentQueryOptions(client: SupabaseClient<Database>, ref: CmsDocumentRef) {
  // Widened to QueryKey so the options can be merged with UseQueryOptions in the hook.
  const queryKey: QueryKey = cmsDocumentQueryKey(ref);

  return queryOptions({
    queryKey,
    queryFn: async (): Promise<CmsDocument | null> => {
      if (ref.kind === 'page') {
        const { data, error } = await client
          .from('pages')
          .select(PAGE_COLUMNS)
          .eq('slug', ref.slug)
          .eq('locale', ref.locale)
          .eq('is_published', true)
          .maybeSingle();
        if (error) {
          throw normalizeError(error);
        }
        return data === null ? null : parsePageRow(data);
      }

      const { data, error } = await client.rpc('current_legal_document', {
        p_doc_type: ref.docType,
        p_locale: ref.locale,
      });
      if (error) {
        throw normalizeError(error);
      }
      return parseLegalRow(data);
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
  });
}

/**
 * Query options for a CMS collection: published FAQ items for a locale, ordered by
 * category, then sort_order. Persisted like documents.
 */
export function cmsCollectionQueryOptions(client: SupabaseClient<Database>, ref: CmsCollectionRef) {
  const queryKey: QueryKey = keys.cms.collection(ref.kind, ref.locale);

  return queryOptions({
    queryKey,
    queryFn: async (): Promise<CmsCollectionItems[typeof ref.kind]> => {
      const { data, error } = await client
        .from('faq_items')
        .select(FAQ_COLUMNS)
        .eq('locale', ref.locale)
        .eq('is_published', true)
        .order('category', { ascending: true })
        .order('sort_order', { ascending: true });
      if (error) {
        throw normalizeError(error);
      }
      return parseFaqRows(data);
    },
    staleTime: CMS_STALE_TIME,
    gcTime: CMS_GC_TIME,
  });
}
