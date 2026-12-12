import type { ReactNode } from 'react';
import type { AppStateStatus } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createQueryClient, keys, type Database } from '@sisig/api';
import type { AppStateSource } from '../lib/session-lifecycle';
import { usePointBalanceLiveUpdates } from './usePointBalanceLiveUpdates';

const USER = '14000000-0000-4000-8000-000000000007';

function fakeRealtimeClient() {
  let onChange: (() => void) | undefined;
  interface FakeChannel {
    on: jest.Mock;
    subscribe: jest.Mock;
  }
  const channel: FakeChannel = {
    on: jest.fn((_type: string, _filter: unknown, handler: () => void) => {
      onChange = handler;
      return channel;
    }),
    subscribe: jest.fn(() => channel),
  };
  const raw = {
    channel: jest.fn(() => channel),
    removeChannel: jest.fn(() => Promise.resolve('ok')),
  };
  return {
    client: raw as unknown as SupabaseClient<Database>,
    raw,
    channel,
    emitChange: () => onChange?.(),
  };
}

function fakeAppState() {
  let listener: ((status: AppStateStatus) => void) | undefined;
  const remove = jest.fn();
  const source: AppStateSource = {
    currentState: 'active',
    addEventListener: (_type, l) => {
      listener = l;
      return { remove };
    },
  };
  return { source, remove, emit: (status: AppStateStatus) => listener?.(status) };
}

function setup(userId: string | null) {
  const queryClient = createQueryClient();
  queryClient.setQueryData(keys.loyalty.points(), { balance: 10 });
  const fake = fakeRealtimeClient();
  const appState = fakeAppState();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => usePointBalanceLiveUpdates(fake.client, userId, appState.source), {
    wrapper,
  });
  const isStale = () => queryClient.getQueryState(keys.loyalty.points())?.isInvalidated;
  return { queryClient, fake, appState, hook, isStale };
}

describe('usePointBalanceLiveUpdates', () => {
  it('refetches points when the balance row changes', () => {
    const { fake, isStale, hook, queryClient } = setup(USER);
    expect(isStale()).toBe(false);

    act(() => fake.emitChange());

    expect(isStale()).toBe(true);
    hook.unmount();
    queryClient.clear();
  });

  it('refetches points when the app returns to the foreground', () => {
    const { appState, isStale, hook, queryClient } = setup(USER);

    act(() => appState.emit('background'));
    expect(isStale()).toBe(false);
    act(() => appState.emit('active'));

    expect(isStale()).toBe(true);
    hook.unmount();
    queryClient.clear();
  });

  it('unsubscribes and stops listening on unmount', () => {
    const { fake, appState, hook, queryClient } = setup(USER);

    hook.unmount();

    expect(fake.raw.removeChannel).toHaveBeenCalledWith(fake.channel);
    expect(appState.remove).toHaveBeenCalled();
    queryClient.clear();
  });

  it('does nothing while signed out', () => {
    const { fake, hook, queryClient } = setup(null);

    expect(fake.raw.channel).not.toHaveBeenCalled();
    hook.unmount();
    queryClient.clear();
  });
});
