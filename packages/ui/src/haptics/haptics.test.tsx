import React from 'react';
import { renderHook } from '@testing-library/react-native';
import { HapticsProvider, useHaptics, type Haptics } from './HapticsProvider';
import { HAPTIC_EVENTS, type HapticEvent } from './hapticEvents';

function mockHaptics(): jest.Mocked<Haptics> {
  return {
    selection: jest.fn(),
    impactLight: jest.fn(),
    notificationSuccess: jest.fn(),
    notificationWarning: jest.fn(),
    notificationError: jest.fn(),
  };
}

function renderUseHaptics(value: Partial<Haptics>) {
  return renderHook(() => useHaptics(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <HapticsProvider value={value}>{children}</HapticsProvider>
    ),
  }).result.current;
}

describe('haptic conventions (UXQ-08)', () => {
  it.each<[HapticEvent, keyof Haptics]>([
    ['categorySelect', 'selection'],
    ['segmentChange', 'selection'],
    ['favouriteToggle', 'impactLight'],
    ['redeemComplete', 'notificationSuccess'],
    ['offerClaimed', 'notificationSuccess'],
    ['pointsEarned', 'notificationSuccess'],
    ['destructiveConfirm', 'notificationWarning'],
  ])('play(%s) plays %s and nothing else', (event, expected) => {
    const haptics = mockHaptics();
    renderUseHaptics(haptics).play(event);

    for (const [name, fn] of Object.entries(haptics)) {
      expect(fn).toHaveBeenCalledTimes(name === expected ? 1 : 0);
    }
  });

  it('covers every event in the table', () => {
    expect(Object.keys(HAPTIC_EVENTS).sort()).toEqual(
      [
        'categorySelect',
        'destructiveConfirm',
        'favouriteToggle',
        'offerClaimed',
        'pointsEarned',
        'redeemComplete',
        'segmentChange',
      ].sort()
    );
  });

  it('keeps methods a partial provider leaves out as no-ops', () => {
    const impactLight = jest.fn();
    const api = renderUseHaptics({ impactLight });
    expect(() => {
      api.play('categorySelect');
      api.play('destructiveConfirm');
      api.notificationError();
    }).not.toThrow();
    api.play('favouriteToggle');
    expect(impactLight).toHaveBeenCalledTimes(1);
  });

  it('is a no-op without a HapticsProvider', () => {
    const api = renderHook(() => useHaptics()).result.current;
    expect(() => api.play('pointsEarned')).not.toThrow();
  });
});
