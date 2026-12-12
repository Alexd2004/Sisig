import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { invalidatePoints, subscribePointBalance, type Database } from '@sisig/api';
import type { AppStateSource } from '../lib/session-lifecycle';

/**
 * Keep the signed-in member's points fresh (LOY-02): refetch the points summary and history
 * when their point_balances row changes (Supabase Realtime, for example after a counter
 * award) and whenever the app comes back to the foreground (the fallback when realtime is
 * down or the change happened while the app was in the background).
 *
 * Mount it once in the signed-in tree (HOME-01). Pass null while signed out. Uses this app's
 * own TanStack copy (useQueryClient), not a hook from @sisig/api.
 */
export function usePointBalanceLiveUpdates(
  client: SupabaseClient<Database>,
  userId: string | null,
  appState: AppStateSource = AppState
): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) {
      return undefined;
    }

    const refresh = (): void => {
      void invalidatePoints(queryClient);
    };

    const unsubscribe = subscribePointBalance(client, userId, refresh);
    const foreground = appState.addEventListener('change', (status) => {
      if (status === 'active') {
        refresh();
      }
    });

    return () => {
      foreground.remove();
      unsubscribe();
    };
  }, [client, userId, appState, queryClient]);
}
