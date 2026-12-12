import { dehydrate, QueryClient } from '@tanstack/react-query';
import { keys } from '@sisig/api';
import { persistOptions, shouldPersistCachedQuery } from './query-persistence';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

describe('persistOptions.dehydrateOptions', () => {
  it('dehydrates only allowlisted queries: menu, the rewards catalogue and CMS content', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(keys.menu.categories(), ['burger']);
    queryClient.setQueryData(keys.menu.list({ category: 'burger' }), []);
    queryClient.setQueryData(keys.loyalty.rewards(), [{ id: 'reward-1' }]);
    queryClient.setQueryData(keys.cms.page('about', 'en-CA'), { bodyMd: '# About' });
    queryClient.setQueryData(keys.cms.collection('faq', 'en-CA'), []);
    queryClient.setQueryData(keys.loyalty.points(), { available_points: 120 });
    queryClient.setQueryData(keys.loyalty.transactions(), []);
    queryClient.setQueryData(keys.profile.me(), { first_name: 'Ana' });
    queryClient.setQueryData(keys.orders.list(), [{ id: 'order-1' }]);

    const persisted = dehydrate(queryClient, persistOptions.dehydrateOptions).queries.map(
      (query) => query.queryKey
    );

    expect(persisted).toHaveLength(5);
    expect(persisted).toEqual(
      expect.arrayContaining([
        keys.menu.categories(),
        keys.menu.list({ category: 'burger' }),
        keys.loyalty.rewards(),
        keys.cms.page('about', 'en-CA'),
        keys.cms.collection('faq', 'en-CA'),
      ])
    );
    queryClient.clear();
  });

  it('keeps the last good data of a query whose refetch failed, and skips queries with no data', async () => {
    const queryClient = new QueryClient({
      // No garbage-collection timers, so Jest can exit.
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    const page = keys.cms.page('about', 'en-CA');
    const never = keys.cms.page('contact', 'en-CA');
    queryClient.setQueryData(page, { bodyMd: '# About' });
    const offline = () => Promise.reject(new Error('Network request failed'));
    await queryClient
      .fetchQuery({ queryKey: page, queryFn: offline, staleTime: 0 })
      .catch(() => {});
    await queryClient.fetchQuery({ queryKey: never, queryFn: offline }).catch(() => {});

    expect(queryClient.getQueryState(page)?.status).toBe('error');
    const persisted = dehydrate(queryClient, persistOptions.dehydrateOptions).queries;

    expect(persisted.map((query) => query.queryKey)).toEqual([page]);
    expect(persisted[0].state.data).toEqual({ bodyMd: '# About' });

    // Past 24 hours, the stale copy is no longer written.
    const query = queryClient.getQueryCache().find({ queryKey: page });
    const tomorrow = (query?.state.dataUpdatedAt ?? 0) + 24 * 60 * 60 * 1000;
    expect(query && shouldPersistCachedQuery(query, tomorrow)).toBe(false);
    queryClient.clear();
  });

  it('never dehydrates mutations', () => {
    expect(persistOptions.dehydrateOptions.shouldDehydrateMutation()).toBe(false);
  });
});
