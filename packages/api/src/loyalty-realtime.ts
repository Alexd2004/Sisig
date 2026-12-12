import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database } from './database.types';

/**
 * Live balance updates (LOY-02). Subscribes to the member's own point_balances row through
 * Supabase Realtime and calls `onChange` when it changes (for example after a counter award).
 * `onChange` also runs each time the channel (re)subscribes, so a change missed while the
 * connection was down is picked up. INSERT and UPDATE only: Realtime checks RLS for those,
 * so a member receives their own row. DELETE events are not filtered or RLS-checked by
 * Realtime, and a balance row is only deleted with its member, so they are not requested.
 *
 * Pair it with invalidatePoints: `subscribePointBalance(client, userId, () => invalidatePoints(qc))`.
 * Returns a function that unsubscribes.
 */
export function subscribePointBalance(
  client: SupabaseClient<Database>,
  userId: string,
  onChange: () => void
): () => void {
  // The id goes into a filter string, so accept a UUID only.
  const id = z.string().uuid().parse(userId);

  const channel = client
    .channel(`point_balances:${id}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'point_balances', filter: `user_id=eq.${id}` },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'point_balances', filter: `user_id=eq.${id}` },
      () => onChange()
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        onChange();
      }
    });

  return () => {
    void client.removeChannel(channel);
  };
}
