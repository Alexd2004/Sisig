import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * One app-wide subscription to the OS Reduce Motion setting, shared by every
 * component that reads it (a skeleton list would otherwise query the OS once
 * per block). The value is kept after the last reader unmounts, so components
 * mounted later start with the right answer.
 */
let reduceMotion = false;
let subscription: { remove(): void } | undefined;
const listeners = new Set<() => void>();
// Bumped by resetReduceMotionCache so an OS answer from before a reset is ignored.
let generation = 0;

function update(enabled: boolean): void {
  if (enabled === reduceMotion) {
    return;
  }
  reduceMotion = enabled;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (subscription === undefined) {
    subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    const asked = generation;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (asked === generation) {
          update(enabled);
        }
      })
      .catch(() => undefined);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && subscription !== undefined) {
      subscription.remove();
      subscription = undefined;
    }
  };
}

const getSnapshot = (): boolean => reduceMotion;

/**
 * True while the OS Reduce Motion setting (iOS) or Remove animations (Android)
 * is on. Follows changes made while the app is open. Every animated component
 * in the kit checks this and jumps straight to its end state when it is true.
 * Before the first OS answer arrives (a few ms after the first mount) it is false.
 */
export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot);
}

/**
 * Test-only: forgets the subscription between tests and sets the cached value
 * (as if the OS had already answered `enabled`).
 */
export function resetReduceMotionCache(enabled = false): void {
  reduceMotion = enabled;
  generation += 1;
  subscription?.remove();
  subscription = undefined;
  listeners.clear();
}
