/**
 * Query key factory for React Query.
 * Centralizes all query keys to prevent duplicates and enable cache invalidation.
 */

export const keys = {
  auth: {
    session: () => ['auth', 'session'] as const,
    user: () => ['auth', 'user'] as const,
  },
  menu: {
    all: () => ['menu'] as const,
    list: (filters?: Record<string, unknown>) => ['menu', 'list', filters] as const,
    categories: () => ['menu', 'categories'] as const,
    item: (id: string) => ['menu', 'item', id] as const,
  },
  orders: {
    all: () => ['orders'] as const,
    list: () => ['orders', 'list'] as const,
    detail: (id: string) => ['orders', 'detail', id] as const,
  },
  loyalty: {
    all: () => ['loyalty'] as const,
    // Points summary (LOY-02 get_my_points_summary). Personal: never persisted.
    points: () => ['loyalty', 'points'] as const,
    // Points history pages (LOY-02 list_my_points_history). Personal: never persisted.
    transactions: () => ['loyalty', 'transactions'] as const,
    // One points history list (LOY-02), under transactions() so prefix invalidation covers it.
    history: (params: { limit: number }) => ['loyalty', 'transactions', params] as const,
    rewards: () => ['loyalty', 'rewards'] as const,
  },
  config: {
    all: () => ['config'] as const,
    // Remote config (PLAT-06). Not on the persisted allowlist: the app keeps the last good
    // config in its own AsyncStorage key, which outlives logout and the 24h cache maxAge.
    app: () => ['config', 'app'] as const,
  },
  cms: {
    // CMS content (MORE-06): published pages, legal documents and FAQ. Public, so persisted.
    all: () => ['cms'] as const,
    page: (slug: string, locale: string) => ['cms', 'page', slug, locale] as const,
    legal: (docType: string, locale: string) => ['cms', 'legal', docType, locale] as const,
    collection: (kind: string, locale: string) => ['cms', 'collection', kind, locale] as const,
  },
  profile: {
    all: () => ['profile'] as const,
    me: () => ['profile', 'me'] as const,
    user: (id: string) => ['profile', 'user', id] as const,
  },
} as const;

/**
 * Allowlist of query-key prefixes that may be written to disk (no personal data).
 * A query is persisted only if its key starts with one of these prefixes:
 * ['menu'] covers every menu query, ['loyalty', 'rewards'] only the rewards catalogue,
 * ['cms'] the published CMS pages, legal documents and FAQ (MORE-06).
 * Loyalty points, profile, orders and auth are never persisted.
 */
export const persistedQueryKeyPrefixes: readonly (readonly unknown[])[] = [
  keys.menu.all(),
  keys.loyalty.rewards(),
  keys.cms.all(),
];

export function shouldPersistQuery(queryKey: readonly unknown[]): boolean {
  return persistedQueryKeyPrefixes.some((prefix) =>
    prefix.every((part, index) => queryKey[index] === part)
  );
}
