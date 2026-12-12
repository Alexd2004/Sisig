import React from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text as RNText } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import { lightTheme } from '../theme/brand';
import {
  freezeAnimationTimers,
  mockReduceMotion,
  renderWithTheme,
  restorePlatform,
  setPlatform,
  settlePromises,
} from '../test-utils';
import { EmptyState } from './EmptyState';
import { ERROR_STATE_DEFAULTS, ErrorState } from './ErrorState';
import { OFFLINE_MESSAGE, OfflineBanner } from './OfflineBanner';
import { Skeleton, SkeletonLayout } from './Skeleton';
import { Spinner } from './Spinner';

beforeEach(() => {
  freezeAnimationTimers();
  jest.clearAllMocks();
  mockReduceMotion(false);
});

afterEach(() => {
  jest.useRealTimers();
  restorePlatform();
  jest.restoreAllMocks();
});

describe('SkeletonLayout', () => {
  it.each(['list', 'card', 'detail'] as const)(
    'renders the %s variant hidden from screen readers',
    (variant) => {
      const { getByTestId, queryByTestId } = renderWithTheme(
        <SkeletonLayout variant={variant} testID="skeleton" />
      );
      // Hidden elements are invisible to RNTL's default (screen-reader-like) queries.
      expect(queryByTestId('skeleton')).toBeNull();
      const root = getByTestId('skeleton', { includeHiddenElements: true });
      expect(root.props.accessibilityElementsHidden).toBe(true);
      expect(root.props.importantForAccessibility).toBe('no-hide-descendants');
    }
  );

  it('draws the requested number of list rows', () => {
    const { UNSAFE_getAllByType } = renderWithTheme(<SkeletonLayout variant="list" count={5} />);
    // Each row is an avatar and two text lines.
    expect(UNSAFE_getAllByType(Skeleton)).toHaveLength(15);
  });

  it('pulses with motion on and stays still with Reduce Motion on', async () => {
    const loop = jest.spyOn(Animated, 'loop');
    mockReduceMotion(false);
    const animated = renderWithTheme(<SkeletonLayout variant="card" />);
    await settlePromises();
    expect(loop).toHaveBeenCalledTimes(1);
    animated.unmount();

    loop.mockClear();
    mockReduceMotion(true);
    renderWithTheme(<SkeletonLayout variant="list" />);
    await settlePromises();
    expect(loop).not.toHaveBeenCalled();
  });

  it('stops pulsing when Reduce Motion is turned on while visible', async () => {
    const toggle = mockReduceMotion(false);
    const stop = jest.fn();
    const start = jest.fn();
    jest.spyOn(Animated, 'loop').mockReturnValue({ start, stop, reset: jest.fn() });
    renderWithTheme(<SkeletonLayout variant="detail" />);
    await settlePromises();
    expect(start).toHaveBeenCalledTimes(1);
    toggle.emit(true);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('starts one pulse for a whole layout, and one per standalone block', async () => {
    const loop = jest.spyOn(Animated, 'loop');
    const layout = renderWithTheme(<SkeletonLayout variant="list" count={5} />);
    await settlePromises();
    expect(loop).toHaveBeenCalledTimes(1);
    layout.unmount();

    loop.mockClear();
    renderWithTheme(<Skeleton />);
    await settlePromises();
    expect(loop).toHaveBeenCalledTimes(1);
  });

  it('uses the border token for blocks', () => {
    const { getByTestId } = renderWithTheme(<Skeleton testID="block" width={80} />);
    const block = getByTestId('block', { includeHiddenElements: true });
    expect(StyleSheet.flatten(block.props.style)).toMatchObject({
      backgroundColor: lightTheme.border,
      width: 80,
    });
  });
});

describe('Spinner', () => {
  it('is a busy progress indicator with a label', () => {
    const { getByLabelText } = renderWithTheme(<Spinner accessibilityLabel="Loading menu" />);
    const spinner = getByLabelText('Loading menu');
    expect(spinner.props.accessibilityRole).toBe('progressbar');
    expect(spinner.props.accessibilityState).toEqual({ busy: true });
  });
});

describe('EmptyState', () => {
  it('shows illustration, title, body and CTA, with the illustration hidden', () => {
    const onPress = jest.fn();
    const { getByRole, getByText, getByTestId, queryByText } = renderWithTheme(
      <EmptyState
        testID="empty"
        illustration={<RNText>art</RNText>}
        title="No favourites yet"
        body="Tap the heart on any dish to save it here."
        action={{ label: 'Browse the menu', onPress }}
      />
    );
    expect(getByRole('header', { name: 'No favourites yet' })).toBeTruthy();
    expect(getByText('Tap the heart on any dish to save it here.')).toBeTruthy();
    expect(getByTestId('empty-illustration', { includeHiddenElements: true })).toBeTruthy();
    expect(queryByText('art')).toBeNull();
    fireEvent.press(getByRole('button', { name: 'Browse the menu' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('ErrorState', () => {
  it('shows illustration, title, body and CTA; retry calls the handler', () => {
    const onRetry = jest.fn();
    const { getByRole, getByText, getByTestId } = renderWithTheme(
      <ErrorState
        testID="error"
        illustration={<RNText>art</RNText>}
        title="Menu didn't load"
        body="Something went wrong on our end."
        retryLabel="Reload menu"
        onRetry={onRetry}
      />
    );
    expect(getByRole('header', { name: "Menu didn't load" })).toBeTruthy();
    expect(getByText('Something went wrong on our end.')).toBeTruthy();
    expect(getByTestId('error-illustration', { includeHiddenElements: true })).toBeTruthy();
    fireEvent.press(getByRole('button', { name: 'Reload menu' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('defaults to copy that does not blame the user, and announces title and body', () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const { getByRole, getByText } = renderWithTheme(<ErrorState onRetry={jest.fn()} />);
    expect(getByRole('header', { name: ERROR_STATE_DEFAULTS.title })).toBeTruthy();
    expect(getByText(ERROR_STATE_DEFAULTS.body)).toBeTruthy();
    expect(getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(`${ERROR_STATE_DEFAULTS.title} ${ERROR_STATE_DEFAULTS.body}`).not.toMatch(
      /\byou(r)?\b|invalid/i
    );
    expect(announce).toHaveBeenCalledWith(
      `${ERROR_STATE_DEFAULTS.title}. ${ERROR_STATE_DEFAULTS.body}`
    );
  });

  it('shows the busy state while an async retry runs', async () => {
    let resolve: () => void = () => undefined;
    const onRetry = jest.fn(() => new Promise<void>((done) => (resolve = done)));
    const { getByRole } = renderWithTheme(<ErrorState onRetry={onRetry} />);
    fireEvent.press(getByRole('button', { name: 'Try again' }));
    expect(getByRole('button', { name: 'Try again' }).props.accessibilityState).toMatchObject({
      busy: true,
    });
    resolve();
    await settlePromises();
    expect(getByRole('button', { name: 'Try again' }).props.accessibilityState).toMatchObject({
      busy: false,
    });
  });
});

describe('OfflineBanner', () => {
  it('keeps a polite live region mounted and shows the message when offline', () => {
    setPlatform('android');
    const { UNSAFE_root, queryByText, rerender, getByText } = renderWithTheme(
      <OfflineBanner visible={false} />
    );
    const liveRegion = UNSAFE_root.findAll(
      (node: { props: Record<string, unknown> }) => node.props.accessibilityLiveRegion === 'polite'
    );
    expect(liveRegion.length).toBeGreaterThan(0);
    expect(queryByText(OFFLINE_MESSAGE)).toBeNull();
    rerender(<OfflineBanner visible />);
    expect(getByText(OFFLINE_MESSAGE)).toBeTruthy();
  });

  it('announces on iOS when it appears, and offers retry when given', () => {
    setPlatform('ios');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const onRetry = jest.fn();
    const { rerender, getByRole } = renderWithTheme(
      <OfflineBanner visible={false} onRetry={onRetry} />
    );
    expect(announce).not.toHaveBeenCalled();
    rerender(<OfflineBanner visible onRetry={onRetry} />);
    expect(announce).toHaveBeenCalledWith(OFFLINE_MESSAGE);
    fireEvent.press(getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
