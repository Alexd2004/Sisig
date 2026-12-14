import type { ReactNode } from 'react';
import type { AppStateStatus } from 'react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@sisig/api';
import type { AppStateSource } from '../lib/session-lifecycle';
import { useCmsCollection, useCmsDocument } from './useCms';

const PAGE_ROW = {
  id: 'page-1',
  locale: 'en-CA',
  title: 'About',
  body_md: '# About',
  hero_image_path: null,
  updated_at: '2026-12-01T10:00:00+00:00',
};

const LEGAL_ROW = {
  id: 'legal-1',
  locale: 'en-CA',
  version: 2,
  body_md: '## Terms',
  effective_at: '2026-11-15T05:00:00+00:00',
  updated_at: '2026-11-10T12:00:00+00:00',
};

function fakeClient() {
  const builder: Record<string, jest.Mock> = {};
  builder.select = jest.fn(() => builder);
  builder.eq = jest.fn(() => builder);
  builder.maybeSingle = jest.fn(() => Promise.resolve({ data: PAGE_ROW, error: null }));
  let orders = 0;
  builder.order = jest.fn(() => {
    orders += 1;
    return orders % 2 === 0 ? Promise.resolve({ data: [], error: null }) : builder;
  });
  const rpc = jest.fn(() => Promise.resolve({ data: LEGAL_ROW, error: null }));
  const client = { from: jest.fn(() => builder), rpc } as unknown as SupabaseClient<Database>;
  return { client, builder, rpc };
}

function fakeAppState() {
  let listener: ((status: AppStateStatus) => void) | undefined;
  const source: AppStateSource = {
    currentState: 'active',
    addEventListener: (_type, next) => {
      listener = next;
      return { remove: () => (listener = undefined) };
    },
  };
  return { source, emit: (status: AppStateStatus) => listener?.(status) };
}

// One client per test (CMS queries keep a 24h gcTime timer), cleared so Jest can exit.
let queryClient: QueryClient;
beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  queryClient.clear();
});

function wrapper({ children }: { children: ReactNode }): JSX.Element {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

describe('useCmsDocument', () => {
  it('returns the page and refetches when the app returns to the foreground', async () => {
    const { client, builder } = fakeClient();
    const appState = fakeAppState();
    const { result } = renderHook(
      () =>
        useCmsDocument(
          client,
          { kind: 'page', slug: 'about', locale: 'en-CA' },
          {
            appState: appState.source,
          }
        ),
      { wrapper }
    );

    await waitFor(() => expect(result.current.data?.title).toBe('About'));
    expect(builder.maybeSingle).toHaveBeenCalledTimes(1);

    act(() => appState.emit('background'));
    expect(builder.maybeSingle).toHaveBeenCalledTimes(1);

    act(() => appState.emit('active'));
    await waitFor(() => expect(builder.maybeSingle).toHaveBeenCalledTimes(2));
  });

  it('exposes legal metadata (version and effective date)', async () => {
    const { client } = fakeClient();
    const { result } = renderHook(
      () =>
        useCmsDocument(
          client,
          { kind: 'legal', docType: 'loyalty_terms', locale: 'en-CA' },
          {
            appState: fakeAppState().source,
          }
        ),
      { wrapper }
    );

    await waitFor(() => expect(result.current.data).toBeTruthy());
    expect(result.current.data).toMatchObject({
      version: 2,
      effectiveDate: '2026-11-15T05:00:00+00:00',
      updatedAt: '2026-11-10T12:00:00+00:00',
    });
  });
});

describe('useCmsCollection', () => {
  it('returns FAQ items and refetches on foreground', async () => {
    const { client, builder } = fakeClient();
    const appState = fakeAppState();
    const { result } = renderHook(
      () =>
        useCmsCollection(client, { kind: 'faq', locale: 'en-CA' }, { appState: appState.source }),
      { wrapper }
    );

    await waitFor(() => expect(result.current.data).toEqual([]));
    act(() => appState.emit('active'));
    await waitFor(() => expect(builder.order).toHaveBeenCalledTimes(4));
  });
});
