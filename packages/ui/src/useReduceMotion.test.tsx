import React from 'react';
import { AccessibilityInfo, Text as RNText } from 'react-native';
import { render } from '@testing-library/react-native';
import { mockReduceMotion, settlePromises } from './test-utils';
import { useReduceMotion } from './useReduceMotion';

function Probe(): JSX.Element {
  return <RNText>{useReduceMotion() ? 'reduced' : 'full'}</RNText>;
}

describe('useReduceMotion', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    mockReduceMotion(false);
  });

  it('reads the OS setting and follows changes while mounted', async () => {
    const toggle = mockReduceMotion(true, { cold: true });
    const { getByText } = render(<Probe />);
    expect(getByText('full')).toBeTruthy();
    await settlePromises();
    expect(getByText('reduced')).toBeTruthy();

    toggle.emit(false);
    expect(getByText('full')).toBeTruthy();
  });

  it('starts later mounts from the last known value and unsubscribes on unmount', async () => {
    mockReduceMotion(true, { cold: true });
    const first = render(<Probe />);
    await settlePromises();
    first.unmount();

    // A slow OS query: the next mount still starts reduced.
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockReturnValue(new Promise(() => {}));
    const remove = jest.fn();
    (AccessibilityInfo.addEventListener as jest.Mock).mockReturnValue({ remove });
    const second = render(<Probe />);
    expect(second.getByText('reduced')).toBeTruthy();
    second.unmount();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('shares one OS subscription between readers', async () => {
    mockReduceMotion(false, { cold: true });
    const view = render(
      <>
        <Probe />
        <Probe />
        <Probe />
      </>
    );
    await settlePromises();
    expect(AccessibilityInfo.addEventListener).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.isReduceMotionEnabled).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});
