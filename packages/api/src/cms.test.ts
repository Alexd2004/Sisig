import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { AppError } from './client';
import {
  CMS_GC_TIME,
  CMS_STALE_TIME,
  cmsCollectionQueryOptions,
  cmsDocumentQueryOptions,
} from './cms';
import { createQueryClient as createSharedQueryClient } from './query-client';
import { keys, shouldPersistQuery } from './query-keys';

// Fixtures shaped like the DATA-10 rows (PR #28).
const PAGE_ROW = {
  id: '6a0f9a4e-3b7e-4c3e-9d55-2f1b8c0e7a11',
  locale: 'en-CA',
  title: 'About Sisig',
  body_md: '# About\n\nFilipino street food.',
  hero_image_path: null,
  updated_at: '2026-12-01T10:00:00+00:00',
};

const LEGAL_ROW = {
  id: '0c4f2f1e-9a51-4d0c-8a0e-6c9d1b2a3f44',
  doc_type: 'terms_of_service',
  locale: 'fr-CA',
  version: 3,
  body_md: '## Conditions',
  effective_at: '2026-11-15T05:00:00+00:00',
  published_at: '2026-11-10T12:00:00+00:00',
  supersedes_id: null,
  created_at: '2026-11-09T12:00:00+00:00',
  updated_at: '2026-11-10T12:00:00+00:00',
};

const NULL_LEGAL_ROW = Object.fromEntries(Object.keys(LEGAL_ROW).map((key) => [key, null]));

const RLS_ERROR = {
  code: '42501',
  message: 'permission denied for table pages',
  details: null,
  hint: null,
};

// CMS queries keep a 24h gcTime timer; clear every client so Jest can exit.
const clients: ReturnType<typeof createSharedQueryClient>[] = [];
function createQueryClient() {
  const client = createSharedQueryClient();
  clients.push(client);
  return client;
}
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
});

interface QueryResult {
  data: unknown;
  error: unknown;
}

/** PostgREST chain: from(t).select(c).eq(...)...maybeSingle() | .order(...).order(...) */
function mockSupabase(result: QueryResult) {
  const builder: Record<string, jest.Mock> = {};
  builder.select = jest.fn(() => builder);
  builder.eq = jest.fn(() => builder);
  builder.maybeSingle = jest.fn().mockResolvedValue(result);
  let orders = 0;
  builder.order = jest.fn(() => {
    orders += 1;
    return orders % 2 === 0 ? Promise.resolve(result) : builder;
  });
  const from = jest.fn(() => builder);
  const rpc = jest.fn().mockResolvedValue(result);
  const client = { from, rpc } as unknown as SupabaseClient<Database>;
  return { client, from, rpc, builder };
}

describe('cmsDocumentQueryOptions: pages', () => {
  const ref = { kind: 'page', slug: 'about', locale: 'en-CA' } as const;

  it('uses a persisted cms key, a 24h staleTime and a gcTime no shorter than the persister maxAge', () => {
    const options = cmsDocumentQueryOptions(mockSupabase({ data: null, error: null }).client, ref);
    expect(options.queryKey).toEqual(keys.cms.page('about', 'en-CA'));
    expect(shouldPersistQuery(options.queryKey)).toBe(true);
    expect(options.staleTime).toBe(24 * 60 * 60 * 1000);
    expect(CMS_STALE_TIME).toBe(options.staleTime);
    expect(options.gcTime).toBe(CMS_GC_TIME);
    expect(CMS_GC_TIME).toBeGreaterThanOrEqual(24 * 60 * 60 * 1000);
  });

  it('reads the published page for the slug and locale and exposes its metadata', async () => {
    const { client, from, builder } = mockSupabase({ data: PAGE_ROW, error: null });

    const doc = await createQueryClient().fetchQuery(cmsDocumentQueryOptions(client, ref));

    expect(from).toHaveBeenCalledWith('pages');
    expect(builder.select).toHaveBeenCalledWith(
      'id, locale, title, body_md, hero_image_path, updated_at'
    );
    expect(builder.eq).toHaveBeenCalledWith('slug', 'about');
    expect(builder.eq).toHaveBeenCalledWith('locale', 'en-CA');
    expect(builder.eq).toHaveBeenCalledWith('is_published', true);
    expect(doc).toEqual({
      kind: 'page',
      id: PAGE_ROW.id,
      locale: 'en-CA',
      title: 'About Sisig',
      bodyMd: PAGE_ROW.body_md,
      version: null,
      effectiveDate: null,
      updatedAt: PAGE_ROW.updated_at,
      heroImagePath: null,
    });
  });

  it('resolves to null when no page is published', async () => {
    const { client } = mockSupabase({ data: null, error: null });
    await expect(
      createQueryClient().fetchQuery(cmsDocumentQueryOptions(client, ref))
    ).resolves.toBeNull();
  });

  it('rejects with a normalized AppError on an RLS error, without retrying', async () => {
    const { client, builder } = mockSupabase({ data: null, error: RLS_ERROR });

    const error = await createQueryClient()
      .fetchQuery(cmsDocumentQueryOptions(client, ref))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('PERMISSION_DENIED');
    expect(builder.maybeSingle).toHaveBeenCalledTimes(1);
  });

  it('rejects a row with an unexpected shape', async () => {
    const { client } = mockSupabase({ data: { ...PAGE_ROW, body_md: 42 }, error: null });

    const error = await createQueryClient()
      .fetchQuery(cmsDocumentQueryOptions(client, ref))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('UNKNOWN_ERROR');
  });
});

describe('cmsDocumentQueryOptions: legal documents', () => {
  const ref = { kind: 'legal', docType: 'terms_of_service', locale: 'fr-CA' } as const;

  it('calls current_legal_document and exposes version and effective date', async () => {
    const { client, rpc } = mockSupabase({ data: LEGAL_ROW, error: null });

    const options = cmsDocumentQueryOptions(client, ref);
    expect(options.queryKey).toEqual(keys.cms.legal('terms_of_service', 'fr-CA'));
    expect(shouldPersistQuery(options.queryKey)).toBe(true);

    const doc = await createQueryClient().fetchQuery(options);

    expect(rpc).toHaveBeenCalledWith('current_legal_document', {
      p_doc_type: 'terms_of_service',
      p_locale: 'fr-CA',
    });
    expect(doc).toEqual({
      kind: 'legal',
      id: LEGAL_ROW.id,
      locale: 'fr-CA',
      title: null,
      bodyMd: '## Conditions',
      version: 3,
      effectiveDate: LEGAL_ROW.effective_at,
      updatedAt: LEGAL_ROW.updated_at,
      heroImagePath: null,
    });
  });

  it('accepts the row wrapped in an array', async () => {
    const { client } = mockSupabase({ data: [LEGAL_ROW], error: null });
    const doc = await createQueryClient().fetchQuery(cmsDocumentQueryOptions(client, ref));
    expect(doc?.version).toBe(3);
  });

  it('resolves to null for the row of NULLs returned when no version is in effect', async () => {
    const { client } = mockSupabase({ data: NULL_LEGAL_ROW, error: null });
    await expect(
      createQueryClient().fetchQuery(cmsDocumentQueryOptions(client, ref))
    ).resolves.toBeNull();
  });
});

describe('cmsCollectionQueryOptions: FAQ', () => {
  const ref = { kind: 'faq', locale: 'en-CA' } as const;
  const FAQ_ROWS = [
    {
      id: 'f1',
      category: 'Loyalty',
      question: 'How do points work?',
      answer_md: 'You earn **10 points** per dollar.',
      sort_order: 0,
      updated_at: '2026-12-01T10:00:00+00:00',
    },
  ];

  it('reads published items for the locale ordered by category and sort order', async () => {
    const { client, from, builder } = mockSupabase({ data: FAQ_ROWS, error: null });

    const options = cmsCollectionQueryOptions(client, ref);
    expect(options.queryKey).toEqual(keys.cms.collection('faq', 'en-CA'));
    expect(shouldPersistQuery(options.queryKey)).toBe(true);
    expect(options.staleTime).toBe(CMS_STALE_TIME);
    expect(options.gcTime).toBe(CMS_GC_TIME);

    const items = await createQueryClient().fetchQuery(options);

    expect(from).toHaveBeenCalledWith('faq_items');
    expect(builder.eq).toHaveBeenCalledWith('locale', 'en-CA');
    expect(builder.eq).toHaveBeenCalledWith('is_published', true);
    expect(builder.order).toHaveBeenNthCalledWith(1, 'category', { ascending: true });
    expect(builder.order).toHaveBeenNthCalledWith(2, 'sort_order', { ascending: true });
    expect(items).toEqual([
      {
        id: 'f1',
        category: 'Loyalty',
        question: 'How do points work?',
        answerMd: 'You earn **10 points** per dollar.',
        sortOrder: 0,
        updatedAt: '2026-12-01T10:00:00+00:00',
      },
    ]);
  });

  it('returns an empty list when nothing is published', async () => {
    const { client } = mockSupabase({ data: [], error: null });
    await expect(
      createQueryClient().fetchQuery(cmsCollectionQueryOptions(client, ref))
    ).resolves.toEqual([]);
  });
});
