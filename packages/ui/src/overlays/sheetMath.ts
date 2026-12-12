/**
 * Pure snap and dismiss maths for Sheet, kept apart from the component so it
 * can be unit tested without driving a real drag gesture.
 */

/** Release speed (pt/ms) above which a drag counts as a fling. */
export const FLING_VELOCITY = 1.2;

/** A release below this fraction of the lowest snap height dismisses the sheet. */
export const DISMISS_FRACTION = 0.75;

/**
 * Sorted, de-duplicated panel heights in pt for snap points given as
 * fractions of `available` height. Fractions are clamped to (0, 1].
 */
export function snapHeights(points: readonly number[], available: number): number[] {
  const fractions = points.map((point) => Math.min(1, Math.max(0.05, point))).sort((a, b) => a - b);
  const heights = fractions.map((fraction) => Math.round(fraction * Math.max(0, available)));
  return heights.filter((height, index) => index === 0 || height !== heights[index - 1]);
}

export type SheetRelease = { type: 'snap'; index: number } | { type: 'dismiss' };

interface ReleaseInput {
  /** Snap heights from snapHeights, ascending. */
  heights: readonly number[];
  /** Snap index the drag started from. */
  index: number;
  /** Vertical drag distance in pt; positive is downwards. */
  dy: number;
  /** Vertical release speed in pt/ms; positive is downwards. */
  vy: number;
}

/** Where a sheet goes when the user lets go of a drag. */
export function resolveRelease({ heights, index, dy, vy }: ReleaseInput): SheetRelease {
  if (heights.length === 0) {
    return { type: 'dismiss' };
  }
  const start = heights[Math.min(Math.max(index, 0), heights.length - 1)];
  const released = start - dy;
  const lowest = heights[0];

  if (vy > FLING_VELOCITY) {
    // Fling down: the next snap below where it was let go, or dismiss.
    const below = [...heights].reverse().findIndex((height) => height < released);
    return below === -1 ? { type: 'dismiss' } : { type: 'snap', index: heights.length - 1 - below };
  }
  if (vy < -FLING_VELOCITY) {
    // Fling up: the next snap above where it was let go, or the top.
    const above = heights.findIndex((height) => height > released);
    return { type: 'snap', index: above === -1 ? heights.length - 1 : above };
  }
  if (released < lowest * DISMISS_FRACTION) {
    return { type: 'dismiss' };
  }
  let nearest = 0;
  heights.forEach((height, candidate) => {
    if (Math.abs(height - released) < Math.abs(heights[nearest] - released)) {
      nearest = candidate;
    }
  });
  return { type: 'snap', index: nearest };
}
