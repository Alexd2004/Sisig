import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  cmsCollectionQueryOptions,
  cmsDocumentQueryOptions,
  type CmsCollectionRef,
  type CmsDocumentRef,
  type Database,
} from '@sisig/api';
import type { AppStateSource } from '../lib/session-lifecycle';

/**
 * Refetches a CMS query whenever the app returns to the foreground. TanStack's focusManager
 * is not wired to AppState in this app (see remote-config.tsx), so each CMS hook does it
 * itself rather than changing focus behaviour for every query. Content is refetched even
 * within its 24h staleTime, because an editor may have just published a change.
 */
function useRefetchOnForeground(refetch: () => unknown, appState: AppStateSource): void {
  useEffect(() => {
    const subscription = appState.addEventListener('change', (status) => {
      if (status === 'active') {
        void refetch();
      }
    });
    return () => subscription.remove();
  }, [appState, refetch]);
}

export interface UseCmsOptions {
  /** Injected in tests; defaults to React Native's AppState. */
  appState?: AppStateSource;
}

/**
 * One CMS document (a page by slug, or the legal document in effect by type) with its
 * metadata (version, effectiveDate, updatedAt). data is null when nothing is published.
 * Persisted to disk, so it is available offline after the first successful load.
 * Render `data` whenever it is present, even if `isError` is true: offline, a failed
 * refetch keeps the cached copy alongside the error.
 * MORE-06; the query options live in @sisig/api (see cms.ts for why the hook is here).
 */
export function useCmsDocument(
  client: SupabaseClient<Database>,
  ref: CmsDocumentRef,
  { appState = AppState }: UseCmsOptions = {}
) {
  const query = useQuery(cmsDocumentQueryOptions(client, ref));
  useRefetchOnForeground(query.refetch, appState);
  return query;
}

/** A CMS collection (published FAQ items for a locale). Persisted like documents. */
export function useCmsCollection(
  client: SupabaseClient<Database>,
  ref: CmsCollectionRef,
  { appState = AppState }: UseCmsOptions = {}
) {
  const query = useQuery(cmsCollectionQueryOptions(client, ref));
  useRefetchOnForeground(query.refetch, appState);
  return query;
}
