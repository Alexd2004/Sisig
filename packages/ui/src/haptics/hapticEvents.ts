import type { Haptics } from './HapticsProvider';

/**
 * Haptic conventions (added in UXQ-08): which feedback each key interaction plays.
 * Screens name the interaction with `useHaptics().play(event)`; this table is the only
 * place that decides the feedback type. See docs/HAPTICS.md.
 *
 * Only these interactions vibrate. Ordinary taps (navigation, list rows, secondary
 * buttons) never do.
 */
export const HAPTIC_EVENTS = {
  /** Category chips on the menu. */
  categorySelect: 'selection',
  /** Segmented controls. */
  segmentChange: 'selection',
  /** Adding or removing a favourite. */
  favouriteToggle: 'impactLight',
  /** A reward redemption completed. */
  redeemComplete: 'notificationSuccess',
  /** An offer was claimed. */
  offerClaimed: 'notificationSuccess',
  /** Points were added to the balance. */
  pointsEarned: 'notificationSuccess',
  /** The confirm button of a destructive Dialog (delete account, cancel order). */
  destructiveConfirm: 'notificationWarning',
} as const satisfies Record<string, keyof Haptics>;

export type HapticEvent = keyof typeof HAPTIC_EVENTS;
