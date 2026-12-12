import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { subscribePointBalance } from './loyalty-realtime';

const USER = '14000000-0000-4000-8000-000000000007';

function fakeRealtimeClient() {
  let changeHandler: (() => void) | undefined;
  let statusHandler: ((status: string) => void) | undefined;
  interface FakeChannel {
    on: jest.Mock;
    subscribe: jest.Mock;
  }
  const channel: FakeChannel = {
    on: jest.fn((_type: string, _filter: unknown, handler: () => void) => {
      changeHandler = handler;
      return channel;
    }),
    subscribe: jest.fn((handler: (status: string) => void) => {
      statusHandler = handler;
      return channel;
    }),
  };
  const client = {
    channel: jest.fn(() => channel),
    removeChannel: jest.fn(() => Promise.resolve('ok')),
  };
  return {
    client: client as unknown as SupabaseClient<Database>,
    raw: client,
    channel,
    emitChange: () => changeHandler?.(),
    emitStatus: (status: string) => statusHandler?.(status),
  };
}

describe('subscribePointBalance', () => {
  it("listens to the member's own point_balances row only", () => {
    const fake = fakeRealtimeClient();

    subscribePointBalance(fake.client, USER, jest.fn());

    expect(fake.raw.channel).toHaveBeenCalledWith(`point_balances:${USER}`);
    expect(fake.channel.on).toHaveBeenCalledTimes(2);
    for (const event of ['INSERT', 'UPDATE']) {
      expect(fake.channel.on).toHaveBeenCalledWith(
        'postgres_changes',
        { event, schema: 'public', table: 'point_balances', filter: `user_id=eq.${USER}` },
        expect.any(Function)
      );
    }
  });

  it('calls onChange on every change and on each (re)subscribe, not on errors', () => {
    const fake = fakeRealtimeClient();
    const onChange = jest.fn();

    subscribePointBalance(fake.client, USER, onChange);
    fake.emitStatus('SUBSCRIBED');
    fake.emitChange();
    fake.emitStatus('CHANNEL_ERROR');
    fake.emitStatus('SUBSCRIBED');

    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('removes the channel when unsubscribed', () => {
    const fake = fakeRealtimeClient();

    const unsubscribe = subscribePointBalance(fake.client, USER, jest.fn());
    unsubscribe();

    expect(fake.raw.removeChannel).toHaveBeenCalledWith(fake.channel);
  });

  it('rejects a user id that is not a UUID, so nothing reaches the filter string', () => {
    const fake = fakeRealtimeClient();

    expect(() => subscribePointBalance(fake.client, 'x,id=neq.0', jest.fn())).toThrow();
    expect(fake.raw.channel).not.toHaveBeenCalled();
  });
});
