import type { ReactNode } from 'react';
import * as ExpoHaptics from 'expo-haptics';
import { AppState } from 'react-native';
import { renderHook } from '@testing-library/react-native';
import { useHaptics, type HapticEvent } from '@sisig/ui';
import { AppHapticsProvider } from './AppHapticsProvider';

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

const mocked = ExpoHaptics as jest.Mocked<typeof ExpoHaptics>;

function play(event: HapticEvent): void {
  const { result } = renderHook(() => useHaptics(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AppHapticsProvider>{children}</AppHapticsProvider>
    ),
  });
  result.current.play(event);
}

function setAppState(value: string): void {
  Object.defineProperty(AppState, 'currentState', { value, configurable: true });
}

const originalAppState = AppState.currentState;

beforeEach(() => {
  jest.clearAllMocks();
  setAppState('active');
});

afterAll(() => {
  setAppState(originalAppState);
});

// UXQ-08 AC1: the key interactions reach expo-haptics with the specified type.
describe('AppHapticsProvider', () => {
  it('plays a light impact for the favourite toggle', () => {
    play('favouriteToggle');
    expect(mocked.impactAsync).toHaveBeenCalledWith('light');
  });

  it.each<HapticEvent>(['redeemComplete', 'offerClaimed', 'pointsEarned'])(
    'plays a success notification for %s',
    (event) => {
      play(event);
      expect(mocked.notificationAsync).toHaveBeenCalledWith('success');
    }
  );

  it('plays a selection tick for category chips', () => {
    play('categorySelect');
    expect(mocked.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it('plays a warning for destructive confirms', () => {
    play('destructiveConfirm');
    expect(mocked.notificationAsync).toHaveBeenCalledWith('warning');
  });

  it('plays nothing while the app is in the background', () => {
    setAppState('background');
    play('pointsEarned');
    expect(mocked.notificationAsync).not.toHaveBeenCalled();
  });
});
