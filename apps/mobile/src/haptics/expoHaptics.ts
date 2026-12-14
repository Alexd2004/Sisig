import * as ExpoHaptics from 'expo-haptics';
import { AppState, Platform } from 'react-native';
import type { Haptics } from '@sisig/ui';
import type { AppStateSource } from '../lib/session-lifecycle';

/**
 * The real haptics implementation (added in UXQ-08). This is the only file in the repo
 * that may import expo-haptics; screens call `useHaptics().play(event)` from @sisig/ui
 * (a lint rule and a grep test enforce it). Conventions: docs/HAPTICS.md.
 *
 * - Fires only while the app is in the foreground (AppState 'active'), never in the background.
 * - OS settings: iOS feedback generators stay silent when Settings > Sounds & Haptics >
 *   System Haptics is off. On Android, expo-haptics 13 (SDK 51) simulates each type with a
 *   short Vibrator waveform, which the OS mutes when vibration is turned off (the
 *   "Vibration & haptics" switch on Android 13+, Do Not Disturb). It does not read the
 *   separate "touch feedback" toggle; see docs/HAPTICS.md for the follow-up.
 * - Failures (no vibrator, unsupported device) are swallowed: haptics never surface an error.
 */

interface ExpoHapticsDeps {
  appState?: Pick<AppStateSource, 'currentState'>;
  platform?: typeof Platform.OS;
}

export function createExpoHaptics({
  appState = AppState,
  platform = Platform.OS,
}: ExpoHapticsDeps = {}): Haptics {
  const fire = (play: () => Promise<void>) => (): void => {
    if (platform === 'web' || appState.currentState !== 'active') {
      return;
    }
    try {
      play().catch(() => undefined);
    } catch {
      // A synchronous throw from the native bridge is ignored too.
    }
  };

  return Object.freeze({
    selection: fire(() => ExpoHaptics.selectionAsync()),
    impactLight: fire(() => ExpoHaptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light)),
    notificationSuccess: fire(() =>
      ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Success)
    ),
    notificationWarning: fire(() =>
      ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning)
    ),
    notificationError: fire(() =>
      ExpoHaptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Error)
    ),
  });
}

/** Created once, so the HapticsProvider value is stable for the app's lifetime. */
export const expoHaptics = createExpoHaptics();
