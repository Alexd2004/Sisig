import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';
import { AppError } from '../client';
import { createQueryClient } from '../query-client';
import { keys, shouldPersistQuery } from '../query-keys';
import {
  fetchPointsHistoryPage,
  invalidatePoints,
  pointsHistoryInfiniteQueryOptions,
  pointsSummaryQueryOptions,
  type PointsHistoryRow,
} from './usePoints';

const SUMMARY = {
  balance: 75,
  lifetime_earned: 100,
  lifetime_redeemed: 25,
  last_activity_at: '2026-12-01T10:00:00.123456+00:00',
  next_reward_id: '14000000-0000-4000-8000-000000000022',
  next_reward_name: 'Free drink',
  next_reward_point_cost: 100,
  points_to_next_reward: 25,
  eligible_rewards_count: 1,
  points_expiring: null,
  points_expiring_at: null,
};

function historyRow(n: number, createdAt: string): PointsHistoryRow {
  return {
    id: `14000000-0000-4000-8000-${String(1000 + n).padStart(12, '0')}`,
    created_at: createdAt,
    delta: 1,
    source_type: 'offer_bonus',
    label_key: 'points.history.offer_bonus',
    location_id: null,
    location_name: null,
    reward_id: null,
    reward_name: null,
    redemption_id: null,
    reversal_of: null,
    reversed_by: null,
  };
}

/** Fake client whose rpc() resolves the queued results in order. single() passes through. */
function mockRpc(results: { data: unknown; error: unknown }[]) {
  const rpc = jest.fn((_fn: string, _args?: unknown) => {
    const result = results.length > 1 ? results.shift()! : results[0];
    return Object.assign(Promise.resolve(result), { single: () => Promise.resolve(result) });
  });
  const client = { rpc } as unknown as SupabaseClient<Database>;
  return { client, rpc };
}

describe('pointsSummaryQueryOptions (usePointsSummary)', () => {
  it('uses the loyalty points key, a short staleTime and is never persisted', () => {
    const { client } = mockRpc([{ data: SUMMARY, error: null }]);
    const options = pointsSummaryQueryOptions(client);

    expect(options.queryKey).toEqual(keys.loyalty.points());
    expect(options.staleTime).toBe(30 * 1000);
    expect(shouldPersistQuery(options.queryKey)).toBe(false);
  });

  it('returns the parsed summary from get_my_points_summary', async () => {
    const { client, rpc } = mockRpc([{ data: SUMMARY, error: null }]);

    const summary = await createQueryClient().fetchQuery(pointsSummaryQueryOptions(client));

    expect(summary).toEqual(SUMMARY);
    expect(rpc).toHaveBeenCalledWith('get_my_points_summary');
  });

  it('rejects a malformed response instead of returning it', async () => {
    const { client } = mockRpc([{ data: { ...SUMMARY, balance: '75' }, error: null }]);

    await expect(
      createQueryClient().fetchQuery(pointsSummaryQueryOptions(client))
    ).rejects.toMatchObject({ code: 'DATABASE_ERROR', message: 'A database error occurred' });
  });

  it('rejects with a normalized AppError when the RPC fails', async () => {
    const { client } = mockRpc([
      {
        data: null,
        error: { code: '42501', message: 'Not authenticated', details: null, hint: null },
      },
    ]);

    const error = await createQueryClient()
      .fetchQuery(pointsSummaryQueryOptions(client))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('PERMISSION_DENIED');
    expect((error as AppError).message).not.toContain('Not authenticated');
  });
});

describe('fetchPointsHistoryPage', () => {
  it('sends no cursor for the first page', async () => {
    const { client, rpc } = mockRpc([{ data: [], error: null }]);

    await fetchPointsHistoryPage(client, { cursor: null, limit: 20 });

    expect(rpc).toHaveBeenCalledWith('list_my_points_history', {
      p_cursor_created_at: undefined,
      p_cursor_id: undefined,
      p_limit: 20,
    });
  });

  it.each([0, 51, 2.5])('rejects a limit of %p before calling the server', async (limit) => {
    const { client, rpc } = mockRpc([{ data: [], error: null }]);

    await expect(fetchPointsHistoryPage(client, { cursor: null, limit })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects a cursor whose id is not a UUID', async () => {
    const { client, rpc } = mockRpc([{ data: [], error: null }]);

    await expect(
      fetchPointsHistoryPage(client, {
        cursor: { createdAt: '2026-01-01T00:00:00Z', id: 'x' },
        limit: 20,
      })
    ).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('keeps rows with a source type this build does not know', async () => {
    const row = { ...historyRow(1, '2026-01-01T00:00:00+00:00'), source_type: 'future_source' };
    const { client } = mockRpc([{ data: [row], error: null }]);

    await expect(fetchPointsHistoryPage(client, { cursor: null, limit: 20 })).resolves.toEqual([
      row,
    ]);
  });

  it('rejects a malformed row with a user-safe AppError', async () => {
    const row = { ...historyRow(1, '2026-01-01T00:00:00+00:00'), delta: 'ten' };
    const { client } = mockRpc([{ data: [row], error: null }]);

    const error = await fetchPointsHistoryPage(client, { cursor: null, limit: 20 }).catch(
      (e: unknown) => e
    );

    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: 'DATABASE_ERROR', message: 'A database error occurred' });
  });
});

describe('pointsHistoryInfiniteQueryOptions (usePointsHistory)', () => {
  it('keys pages under loyalty transactions, never persisted', () => {
    const { client } = mockRpc([{ data: [], error: null }]);
    const options = pointsHistoryInfiniteQueryOptions(client);

    expect(options.queryKey).toEqual(keys.loyalty.history({ limit: 20 }));
    expect(shouldPersistQuery(options.queryKey)).toBe(false);
  });

  it('passes the last row back unchanged as the next cursor, microseconds included', async () => {
    const page1 = [
      historyRow(3, '2026-06-01T00:02:00.654321+00:00'),
      historyRow(2, '2026-06-01T00:01:00.123456+00:00'),
    ];
    const page2 = [historyRow(1, '2026-06-01T00:00:00.000001+00:00')];
    const { client, rpc } = mockRpc([
      { data: page1, error: null },
      { data: page1, error: null },
      { data: page2, error: null },
    ]);
    const queryClient = createQueryClient();
    const options = pointsHistoryInfiniteQueryOptions(client, { limit: 2 });

    const first = await queryClient.fetchInfiniteQuery(options);
    const next = options.getNextPageParam(page1, first.pages, null, first.pageParams);

    expect(next).toEqual({ createdAt: '2026-06-01T00:01:00.123456+00:00', id: page1[1].id });

    // staleTime 0 refetches page 1, then fetches page 2 with its cursor.
    await queryClient.fetchInfiniteQuery({ ...options, pages: 2, staleTime: 0 });

    expect(rpc).toHaveBeenLastCalledWith('list_my_points_history', {
      p_cursor_created_at: '2026-06-01T00:01:00.123456+00:00',
      p_cursor_id: page1[1].id,
      p_limit: 2,
    });
  });

  it('stops after a short page', () => {
    const { client } = mockRpc([{ data: [], error: null }]);
    const options = pointsHistoryInfiniteQueryOptions(client, { limit: 2 });
    const page = [historyRow(1, '2026-06-01T00:00:00+00:00')];

    expect(options.getNextPageParam(page, [page], null, [null])).toBeUndefined();
    expect(options.getNextPageParam([], [[]], null, [null])).toBeUndefined();
  });
});

describe('invalidatePoints', () => {
  it('marks the summary and every history page stale, and nothing else', async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(keys.loyalty.points(), SUMMARY);
    queryClient.setQueryData(keys.loyalty.history({ limit: 20 }), {
      pages: [],
      pageParams: [],
    });
    queryClient.setQueryData(keys.loyalty.rewards(), []);

    await invalidatePoints(queryClient);

    expect(queryClient.getQueryState(keys.loyalty.points())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keys.loyalty.history({ limit: 20 }))?.isInvalidated).toBe(
      true
    );
    expect(queryClient.getQueryState(keys.loyalty.rewards())?.isInvalidated).toBe(false);
  });
});
