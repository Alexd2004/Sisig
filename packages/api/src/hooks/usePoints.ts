import {
  infiniteQueryOptions,
  queryOptions,
  QueryClient,
  QueryKey,
  useInfiniteQuery,
  useQuery,
  UseQueryOptions,
} from '@tanstack/react-query';
import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database } from '../database.types';
import { keys } from '../query-keys';
import { AppError, normalizeError } from '../client';

/**
 * Member points API (LOY-02): the balance summary and the paginated points history, read
 * through the get_my_points_summary and list_my_points_history RPCs. Both return only the
 * signed-in member's own data. Points never change from the client: postings happen on the
 * server (private.post_points, LOY-01).
 *
 * In apps/mobile, pass the options to the app's own useQuery / useInfiniteQuery instead of
 * calling usePointsSummary / usePointsHistory (this package resolves another React copy; see
 * CONTRIBUTING.md, Data Layer).
 */

/** How long the summary counts as fresh. Short: balances change at the counter. */
export const POINTS_STALE_TIME = 30 * 1000;
export const POINTS_HISTORY_PAGE_SIZE = 20;
export const POINTS_HISTORY_MAX_PAGE_SIZE = 50;

/** Source types this build knows. A newer server may send others; rows still parse. */
export type PointsSourceType = Database['public']['Enums']['points_source_type'];

const int = z.number().int();
const uuid = z.string().uuid();
const timestamp = z.string().min(1);

export const pointsSummarySchema = z.object({
  balance: int,
  lifetime_earned: int,
  lifetime_redeemed: int,
  last_activity_at: timestamp.nullable(),
  next_reward_id: uuid.nullable(),
  next_reward_name: z.string().nullable(),
  next_reward_point_cost: int.nullable(),
  points_to_next_reward: int.nullable(),
  eligible_rewards_count: int,
  points_expiring: int.nullable(),
  points_expiring_at: timestamp.nullable(),
});

export type PointsSummary = z.infer<typeof pointsSummarySchema>;

export const pointsHistoryRowSchema = z.object({
  id: uuid,
  /** The exact string the server sent. Pass it back unchanged as the cursor. */
  created_at: timestamp,
  delta: int,
  // A plain string, not an enum: a source type added by a later migration must not make
  // older app builds reject the whole page. label_key gives the UI a copy key either way.
  source_type: z.string() as z.ZodType<PointsSourceType | (string & {})>,
  /** Copy key for the row's label, `points.history.<source_type>`. */
  label_key: z.string(),
  location_id: uuid.nullable(),
  location_name: z.string().nullable(),
  reward_id: uuid.nullable(),
  reward_name: z.string().nullable(),
  redemption_id: uuid.nullable(),
  reversal_of: uuid.nullable(),
  reversed_by: uuid.nullable(),
});

export type PointsHistoryRow = z.infer<typeof pointsHistoryRowSchema>;

/** Keyset cursor: the last row's created_at (unchanged string) and id. */
export interface PointsHistoryCursor {
  createdAt: string;
  id: string;
}

export const pointsHistoryPageInputSchema = z.object({
  cursor: z.object({ createdAt: timestamp, id: uuid }).nullable(),
  limit: int.min(1).max(POINTS_HISTORY_MAX_PAGE_SIZE),
});

export type PointsHistoryPageInput = z.infer<typeof pointsHistoryPageInputSchema>;

/**
 * Parse with zod, throwing an AppError with a fixed, user-safe message on failure (the
 * zod issues stay in `details`), as every query error must be (CONVENTIONS.md, Errors).
 */
function parseOrThrow<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  value: unknown,
  what: string,
  code: 'VALIDATION_ERROR' | 'DATABASE_ERROR'
): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError(
      code === 'VALIDATION_ERROR' ? 'Invalid request' : 'A database error occurred',
      code,
      { what, issues: result.error.issues }
    );
  }
  return result.data;
}

/** Fetch the signed-in member's points summary (one row). */
export async function fetchPointsSummary(client: SupabaseClient<Database>): Promise<PointsSummary> {
  const { data, error } = await client.rpc('get_my_points_summary').single();

  if (error) {
    throw normalizeError(error);
  }

  return parseOrThrow(pointsSummarySchema, data, 'get_my_points_summary', 'DATABASE_ERROR');
}

/** Fetch one page of the signed-in member's points history, newest first. */
export async function fetchPointsHistoryPage(
  client: SupabaseClient<Database>,
  input: PointsHistoryPageInput
): Promise<PointsHistoryRow[]> {
  const { cursor, limit } = parseOrThrow(
    pointsHistoryPageInputSchema,
    input,
    'list_my_points_history input',
    'VALIDATION_ERROR'
  );

  const { data, error } = await client.rpc('list_my_points_history', {
    p_cursor_created_at: cursor?.createdAt,
    p_cursor_id: cursor?.id,
    p_limit: limit,
  });

  if (error) {
    throw normalizeError(error);
  }

  return parseOrThrow(
    z.array(pointsHistoryRowSchema),
    data ?? [],
    'list_my_points_history',
    'DATABASE_ERROR'
  );
}

/**
 * Query options for the points summary. Not persisted (personal data). Invalidate it with
 * invalidatePoints after any action that changes points.
 */
export function pointsSummaryQueryOptions(client: SupabaseClient<Database>) {
  // Widened to QueryKey so the options can be merged with UseQueryOptions in the hook.
  const queryKey: QueryKey = keys.loyalty.points();

  return queryOptions({
    queryKey,
    queryFn: () => fetchPointsSummary(client),
    staleTime: POINTS_STALE_TIME,
  });
}

/**
 * Infinite query options for the points history: pages of `limit` rows (default 20), each
 * page requested with the previous page's last row as the keyset cursor. A short page ends
 * the list. Not persisted (personal data).
 */
export function pointsHistoryInfiniteQueryOptions(
  client: SupabaseClient<Database>,
  { limit = POINTS_HISTORY_PAGE_SIZE }: { limit?: number } = {}
) {
  return infiniteQueryOptions({
    queryKey: keys.loyalty.history({ limit }) as QueryKey,
    queryFn: ({ pageParam }: { pageParam: PointsHistoryCursor | null }) =>
      fetchPointsHistoryPage(client, { cursor: pageParam, limit }),
    initialPageParam: null as PointsHistoryCursor | null,
    getNextPageParam: (lastPage: PointsHistoryRow[]): PointsHistoryCursor | undefined => {
      const last = lastPage[lastPage.length - 1];
      if (lastPage.length < limit || !last) {
        return undefined;
      }
      return { createdAt: last.created_at, id: last.id };
    },
    staleTime: POINTS_STALE_TIME,
  });
}

/**
 * Mark the points summary and history stale so mounted screens refetch. Call it after any
 * mutation that earns or spends points, on app foreground and on a realtime balance change.
 */
export function invalidatePoints(
  queryClient: Pick<QueryClient, 'invalidateQueries'>
): Promise<void> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.loyalty.points() }),
    queryClient.invalidateQueries({ queryKey: keys.loyalty.transactions() }),
  ]).then(() => undefined);
}

/** The signed-in member's points summary. Thin wrapper over pointsSummaryQueryOptions. */
export function usePointsSummary(
  client: SupabaseClient<Database>,
  options?: Omit<UseQueryOptions<PointsSummary>, 'queryKey' | 'queryFn'>
) {
  return useQuery({
    ...pointsSummaryQueryOptions(client),
    ...options,
  });
}

/** The signed-in member's points history as an infinite query. */
export function usePointsHistory(client: SupabaseClient<Database>, options?: { limit?: number }) {
  return useInfiniteQuery(pointsHistoryInfiniteQueryOptions(client, options));
}
