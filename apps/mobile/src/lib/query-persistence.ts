import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Query } from '@tanstack/react-query';
import { shouldPersistQuery } from '@sisig/api';

const CACHE_KEY = 'sisig.query-cache';

/** Bump when the shape of a persisted query changes, so old caches are discarded. */
const CACHE_BUSTER = 'v1';

export const queryPersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: CACHE_KEY,
});

/** Oldest data written to disk, and the persister's maxAge. */
const MAX_PERSISTED_AGE = 24 * 60 * 60 * 1000;

/**
 * Whether a query is written to disk: allowlisted, and either successful or holding good
 * data less than MAX_PERSISTED_AGE old.
 *
 * A query whose latest refetch failed (for example offline) keeps its last good data in
 * memory with status 'error'. It is still written while that data is under 24 hours old, so
 * a failed offline refetch does not wipe the disk copy that offline reading depends on
 * (MORE-06). Past 24 hours it is dropped, as it was before. Queries that never succeeded
 * have no data and are skipped.
 */
export function shouldPersistCachedQuery(query: Query, now: number = Date.now()): boolean {
  if (!shouldPersistQuery(query.queryKey)) {
    return false;
  }
  const { status, data, dataUpdatedAt } = query.state;
  return status === 'success' || (data !== undefined && now - dataUpdatedAt < MAX_PERSISTED_AGE);
}

/**
 * Options for PersistQueryClientProvider (mounted by the root layout).
 * Only queries passing shouldPersistCachedQuery are written. Mutations are never persisted.
 */
export const persistOptions = {
  persister: queryPersister,
  maxAge: MAX_PERSISTED_AGE,
  buster: CACHE_BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: (query: Query) => shouldPersistCachedQuery(query),
    shouldDehydrateMutation: () => false,
  },
};

/** Remove the persisted query cache from disk (used on logout). */
export async function clearPersistedQueries(): Promise<void> {
  await queryPersister.removeClient();
}
