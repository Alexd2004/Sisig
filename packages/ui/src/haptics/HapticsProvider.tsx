import React, { createContext, useContext, useMemo } from 'react';
import { HAPTIC_EVENTS, type HapticEvent } from './hapticEvents';

/**
 * Haptic feedback seam. The default implementation does nothing, so the kit and its
 * tests need no native module. The mobile app supplies the real implementation, backed
 * by expo-haptics (UXQ-08: apps/mobile/src/haptics/expoHaptics.ts), by wrapping the app
 * in HapticsProvider. Conventions are in docs/HAPTICS.md.
 */
export interface Haptics {
  /** Selection tick (category chips, segmented controls). Added in UXQ-08. */
  selection(): void;
  /** Light impact: primary Button presses (THEME-02) and the favourite toggle. */
  impactLight(): void;
  /** Success notification, used by success toasts (added in THEME-04). */
  notificationSuccess(): void;
  /** Warning notification, for destructive confirms. Added in UXQ-08. */
  notificationWarning(): void;
  /** Error notification, used by error toasts (added in THEME-04). */
  notificationError(): void;
}

/** What useHaptics() returns: the primitives plus the semantic `play` (UXQ-08). */
export interface HapticsApi extends Haptics {
  /**
   * Plays the conventional feedback for a key interaction (see HAPTIC_EVENTS).
   * Screens use this rather than the primitives. A success toast already plays the
   * success haptic, so do not also call play() for the same moment.
   */
  play(event: HapticEvent): void;
}

const noopHaptics: Haptics = {
  selection: () => undefined,
  impactLight: () => undefined,
  notificationSuccess: () => undefined,
  notificationWarning: () => undefined,
  notificationError: () => undefined,
};

function withPlay(haptics: Haptics): HapticsApi {
  return { ...haptics, play: (event) => haptics[HAPTIC_EVENTS[event]]() };
}

const HapticsContext = createContext<HapticsApi>(withPlay(noopHaptics));

interface HapticsProviderProps {
  /** Methods left out fall back to the no-op. Keep the object stable (module level or memoized). */
  value: Partial<Haptics>;
  children: React.ReactNode;
}

export function HapticsProvider({ value, children }: HapticsProviderProps): JSX.Element {
  const merged = useMemo<HapticsApi>(() => withPlay({ ...noopHaptics, ...value }), [value]);
  return <HapticsContext.Provider value={merged}>{children}</HapticsContext.Provider>;
}

/** The active haptics implementation (a no-op unless a HapticsProvider is mounted). */
export function useHaptics(): HapticsApi {
  return useContext(HapticsContext);
}
