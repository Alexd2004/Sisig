import React, { createContext, useContext, useMemo } from 'react';

/**
 * Haptic feedback seam. expo-haptics is not installed yet (it is a native module
 * and would force a dev client rebuild), so the default implementation does
 * nothing. UXQ-08 wires the real implementation by wrapping the app in
 * HapticsProvider, for example:
 *
 *   // Module level (or memoized), so the context value is stable across renders.
 *   // Each call returns a promise; never let a haptics failure surface as an error.
 *   const ignore = () => undefined;
 *   const haptics = {
 *     impactLight: () => {
 *       Haptics.impactAsync(ImpactFeedbackStyle.Light).catch(ignore);
 *     },
 *     notificationSuccess: () => {
 *       Haptics.notificationAsync(NotificationFeedbackType.Success).catch(ignore);
 *     },
 *     notificationError: () => {
 *       Haptics.notificationAsync(NotificationFeedbackType.Error).catch(ignore);
 *     },
 *   };
 *   <HapticsProvider value={haptics}>
 */
export interface Haptics {
  /** Light impact, used on primary actions per the haptics convention. */
  impactLight(): void;
  /** Success notification, used by success toasts (added in THEME-04). */
  notificationSuccess(): void;
  /** Error notification, used by error toasts (added in THEME-04). */
  notificationError(): void;
}

const noopHaptics: Haptics = {
  impactLight: () => undefined,
  notificationSuccess: () => undefined,
  notificationError: () => undefined,
};

const HapticsContext = createContext<Haptics>(noopHaptics);

interface HapticsProviderProps {
  /** Methods left out fall back to the no-op. */
  value: Partial<Haptics>;
  children: React.ReactNode;
}

export function HapticsProvider({ value, children }: HapticsProviderProps): JSX.Element {
  const merged = useMemo<Haptics>(() => ({ ...noopHaptics, ...value }), [value]);
  return <HapticsContext.Provider value={merged}>{children}</HapticsContext.Provider>;
}

/** The active haptics implementation (a no-op unless a HapticsProvider is mounted). */
export function useHaptics(): Haptics {
  return useContext(HapticsContext);
}
