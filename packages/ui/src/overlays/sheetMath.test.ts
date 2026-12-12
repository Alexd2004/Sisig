import { FLING_VELOCITY, resolveRelease, snapHeights } from './sheetMath';

describe('snapHeights', () => {
  it('turns fractions into ascending, de-duplicated heights', () => {
    expect(snapHeights([0.9, 0.5], 800)).toEqual([400, 720]);
    expect(snapHeights([0.5, 0.5], 800)).toEqual([400]);
  });

  it('clamps fractions into range and treats negative space as zero', () => {
    expect(snapHeights([2, 0], 100)).toEqual([5, 100]);
    expect(snapHeights([0.5], -10)).toEqual([0]);
  });
});

describe('resolveRelease', () => {
  const heights = [400, 720];

  it('snaps to the nearest height on a slow release', () => {
    expect(resolveRelease({ heights, index: 0, dy: -200, vy: 0 })).toEqual({
      type: 'snap',
      index: 1,
    });
    expect(resolveRelease({ heights, index: 1, dy: 100, vy: 0 })).toEqual({
      type: 'snap',
      index: 1,
    });
    expect(resolveRelease({ heights, index: 1, dy: 250, vy: 0 })).toEqual({
      type: 'snap',
      index: 0,
    });
  });

  it('dismisses when dragged well below the lowest snap point', () => {
    expect(resolveRelease({ heights, index: 0, dy: 50, vy: 0 })).toEqual({
      type: 'snap',
      index: 0,
    });
    expect(resolveRelease({ heights, index: 0, dy: 120, vy: 0 })).toEqual({ type: 'dismiss' });
  });

  it('follows a fling to the next snap point in its direction', () => {
    const fast = FLING_VELOCITY + 0.1;
    expect(resolveRelease({ heights, index: 1, dy: 20, vy: fast })).toEqual({
      type: 'snap',
      index: 0,
    });
    expect(resolveRelease({ heights, index: 0, dy: 10, vy: fast })).toEqual({ type: 'dismiss' });
    expect(resolveRelease({ heights, index: 0, dy: -10, vy: -fast })).toEqual({
      type: 'snap',
      index: 1,
    });
    expect(resolveRelease({ heights, index: 1, dy: 0, vy: -fast })).toEqual({
      type: 'snap',
      index: 1,
    });
  });

  it('dismisses when there is nothing to snap to', () => {
    expect(resolveRelease({ heights: [], index: 0, dy: 0, vy: 0 })).toEqual({ type: 'dismiss' });
  });
});
