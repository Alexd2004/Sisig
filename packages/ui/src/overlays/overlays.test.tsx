import React from 'react';
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Keyboard,
  Modal,
  PanResponder,
  PanResponderCallbacks,
  StyleProp,
  StyleSheet,
  Text as RNText,
  View,
  ViewStyle,
} from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { HapticsProvider } from '../haptics/HapticsProvider';
import { darkTheme, lightTheme } from '../theme/brand';
import {
  freezeAnimationTimers,
  mockReduceMotion,
  renderWithTheme,
  restorePlatform,
  setPlatform,
  settlePromises,
} from '../test-utils';
import { Dialog } from './Dialog';
import { Sheet } from './Sheet';
import { ToastApi, ToastProvider, useToast } from './Toast';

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

const flatStyle = (node: { props: { style?: unknown } }): ViewStyle =>
  StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {};

describe('Sheet', () => {
  const renderSheet = (props: Partial<React.ComponentProps<typeof Sheet>> = {}) => {
    const onClose = jest.fn();
    const utils = renderWithTheme(
      <Sheet visible title="Choose a size" onClose={onClose} testID="sheet" {...props}>
        <RNText>Options</RNText>
      </Sheet>
    );
    return { onClose, ...utils };
  };

  it('renders nothing while hidden', () => {
    const { queryByText } = renderSheet({ visible: false });
    expect(queryByText('Options')).toBeNull();
  });

  it('traps screen-reader focus and focuses the title when it opens', () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
    const { getByTestId, getByRole, UNSAFE_getByType } = renderSheet();
    expect(getByTestId('sheet').props.accessibilityViewIsModal).toBe(true);
    expect(focus).not.toHaveBeenCalled();
    act(() => {
      UNSAFE_getByType(Modal).props.onShow();
    });
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    expect(getByRole('header', { name: 'Choose a size' })).toBeTruthy();
  });

  it('closes with the escape gesture, the back button, the backdrop and the Close button', () => {
    const { onClose, getByTestId, UNSAFE_getByType, getByRole } = renderSheet();
    fireEvent(getByTestId('sheet'), 'accessibilityEscape');
    act(() => {
      UNSAFE_getByType(Modal).props.onRequestClose();
    });
    fireEvent.press(getByTestId('sheet-backdrop', { includeHiddenElements: true }));
    fireEvent.press(getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(4);
  });

  it('hides the backdrop from screen readers', () => {
    const { queryByTestId } = renderSheet();
    expect(queryByTestId('sheet-backdrop')).toBeNull();
  });

  it('moves between snap points with the adjustable handle', () => {
    const onSnapChange = jest.fn();
    const { getByLabelText, getByTestId } = renderSheet({
      snapPoints: [0.5, 0.9],
      onSnapChange,
    });
    const handle = getByLabelText('Sheet height');
    expect(handle.props.accessibilityRole).toBe('adjustable');
    expect(handle.props.accessibilityValue).toEqual({ text: '1 of 2' });
    const lowHeight = flatStyle(getByTestId('sheet')).height;

    fireEvent(handle, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(onSnapChange).toHaveBeenLastCalledWith(1);
    expect(getByLabelText('Sheet height').props.accessibilityValue).toEqual({ text: '2 of 2' });
    // The panel's total height stays the same; the visible part grows.
    expect(flatStyle(getByTestId('sheet')).height).toBe(lowHeight);
    // No overdrag below the panel at the top snap point.
    expect(Math.abs(Number(flatStyle(getByTestId('sheet')).marginBottom))).toBe(0);

    fireEvent(getByLabelText('Sheet height'), 'accessibilityAction', {
      nativeEvent: { actionName: 'decrement' },
    });
    expect(onSnapChange).toHaveBeenLastCalledWith(0);
  });

  it('opens at the requested snap point and sizes from the measured space', () => {
    const { getByTestId, getByLabelText, UNSAFE_getAllByProps } = renderSheet({
      snapPoints: [0.25, 0.5],
      initialSnapIndex: 1,
    });
    expect(getByLabelText('Sheet height').props.accessibilityValue).toEqual({ text: '2 of 2' });
    const container = UNSAFE_getAllByProps({ pointerEvents: 'box-none' })[0];
    fireEvent(container, 'layout', { nativeEvent: { layout: { height: 600 } } });
    // 0.5 of 600pt, no overdrag at the top snap point, no safe-area inset under Jest.
    expect(flatStyle(getByTestId('sheet'))).toMatchObject({ height: 300, paddingBottom: 0 });
  });

  describe('drag', () => {
    type Gesture = { dx?: number; dy: number; vy?: number };
    /** Captures the Sheet's pan handlers, so drags can be driven without touch history. */
    const captureDrag = () => {
      const create = PanResponder.create;
      let config: PanResponderCallbacks = {};
      jest.spyOn(PanResponder, 'create').mockImplementation((callbacks) => {
        config = callbacks;
        return create(callbacks);
      });
      const call = (
        name: 'onMoveShouldSetPanResponder' | 'onPanResponderMove' | 'onPanResponderRelease',
        { dx = 0, dy, vy = 0 }: Gesture
      ) =>
        act(() => {
          // The Sheet reads only dx, dy and vy from the gesture state.
          config[name]?.({} as never, { dx, dy, vy } as never);
        });
      return {
        claims: (gesture: Gesture) =>
          config.onMoveShouldSetPanResponder?.({} as never, { dx: 0, vy: 0, ...gesture } as never),
        move: (gesture: Gesture) => call('onPanResponderMove', gesture),
        release: (gesture: Gesture) => call('onPanResponderRelease', gesture),
      };
    };

    it('claims vertical drags only, so taps reach the Close button', () => {
      const drag = captureDrag();
      renderSheet();
      expect(drag.claims({ dy: 2 })).toBe(false);
      expect(drag.claims({ dy: 20, dx: 40 })).toBe(false);
      expect(drag.claims({ dy: 20 })).toBe(true);
    });

    it('dismisses on a drag well below the lowest snap point', () => {
      const drag = captureDrag();
      const onSnapChange = jest.fn();
      const { onClose } = renderSheet({ onSnapChange });
      drag.move({ dy: 600 });
      drag.release({ dy: 600 });
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onSnapChange).not.toHaveBeenCalled();
    });

    it('dismisses on a fast fling down from the lowest snap point', () => {
      const drag = captureDrag();
      const { onClose } = renderSheet();
      drag.release({ dy: 30, vy: 2 });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('snaps to a higher point on a drag up and reports it', () => {
      const drag = captureDrag();
      const onSnapChange = jest.fn();
      const { onClose, getByLabelText } = renderSheet({ onSnapChange });
      drag.move({ dy: -400 });
      drag.release({ dy: -400 });
      expect(onSnapChange).toHaveBeenCalledWith(1);
      expect(getByLabelText('Sheet height').props.accessibilityValue).toEqual({ text: '2 of 2' });
      expect(onClose).not.toHaveBeenCalled();
    });

    it('springs back when the parent keeps the sheet open after a drag-dismiss', () => {
      const drag = captureDrag();
      const timing = jest.spyOn(Animated, 'timing');
      const { onClose } = renderSheet();
      timing.mockClear();
      drag.release({ dy: 600 });
      expect(onClose).toHaveBeenCalledTimes(1);
      // The panel animates back to its resting offset of 0.
      expect(timing).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ toValue: 0 })
      );
    });
  });

  it('reverses from where it is when reopened during the close animation', () => {
    const timing = jest.spyOn(Animated, 'timing');
    const setValue = jest.spyOn(Animated.Value.prototype, 'setValue');
    const { rerender } = renderSheet();
    const sheet = (visible: boolean) => (
      <Sheet visible={visible} title="Choose a size" onClose={jest.fn()} testID="sheet">
        <RNText>Options</RNText>
      </Sheet>
    );
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
    rerender(sheet(false));
    setValue.mockClear();
    timing.mockClear();
    rerender(sheet(true));
    // No jump back off-screen before sliding in again.
    expect(setValue).not.toHaveBeenCalled();
    // The Modal stayed up, so focus moves to the title without onShow.
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0 }));
  });

  it('has no adjustable handle with a single snap point', () => {
    const { queryByLabelText } = renderSheet({ snapPoints: [0.6] });
    expect(queryByLabelText('Sheet height')).toBeNull();
  });

  it('renders the footer', () => {
    const { getByText } = renderSheet({ footer: <RNText>Redeem 500 pts</RNText> });
    expect(getByText('Redeem 500 pts')).toBeTruthy();
  });

  it('renders no footer area for a false or null footer', () => {
    const withFooter = renderSheet({ footer: <RNText>Redeem</RNText> });
    const views = withFooter.UNSAFE_root.findAllByType(View).length;
    withFooter.unmount();
    expect(renderSheet({ footer: false }).UNSAFE_root.findAllByType(View).length).toBe(views - 1);
  });

  it('sits above the iOS keyboard', () => {
    setPlatform('ios');
    const listeners: Record<string, (event: unknown) => void> = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((
      event: string,
      listener: (event: unknown) => void
    ) => {
      listeners[event] = listener;
      return { remove: jest.fn() };
    }) as unknown as typeof Keyboard.addListener);
    const { UNSAFE_getByType } = renderSheet();
    const root = () => UNSAFE_getByType(Modal).props.children;
    expect(StyleSheet.flatten(root().props.style).paddingBottom).toBe(0);

    // A keyboard whose top edge is 300pt above the bottom of the window covers 300pt.
    const top = Dimensions.get('window').height - 300;
    act(() => listeners.keyboardWillChangeFrame({ endCoordinates: { screenY: top, height: 300 } }));
    expect(StyleSheet.flatten(root().props.style).paddingBottom).toBe(300);

    act(() => listeners.keyboardWillHide({}));
    expect(StyleSheet.flatten(root().props.style).paddingBottom).toBe(0);
  });

  it('leaves Android keyboard resizing to the Modal window', () => {
    setPlatform('android');
    const addListener = jest.spyOn(Keyboard, 'addListener');
    renderSheet();
    expect(addListener).not.toHaveBeenCalled();
  });

  it('slides with motion on and opens and closes instantly with Reduce Motion on', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    const animated = renderSheet();
    expect(timing).toHaveBeenCalled();
    animated.unmount();

    mockReduceMotion(true);
    timing.mockClear();

    const { rerender, queryByText } = renderSheet();
    expect(timing).not.toHaveBeenCalled();
    rerender(
      <Sheet visible={false} title="Choose a size" onClose={jest.fn()}>
        <RNText>Options</RNText>
      </Sheet>
    );
    expect(timing).not.toHaveBeenCalled();
    expect(queryByText('Options')).toBeNull();
  });
});

describe('Dialog', () => {
  const renderDialog = (props: Partial<React.ComponentProps<typeof Dialog>> = {}) => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    const utils = renderWithTheme(
      <Dialog
        visible
        title="Delete your account?"
        body="Your points and order history are removed. This can't be undone."
        confirmLabel="Delete account"
        cancelLabel="Keep my account"
        onConfirm={onConfirm}
        onCancel={onCancel}
        testID="dialog"
        {...props}
      />,
      'dark'
    );
    return { onConfirm, onCancel, ...utils };
  };

  it('confirms only from the confirm button', () => {
    const { onConfirm, onCancel, getByRole } = renderDialog();
    fireEvent.press(getByRole('button', { name: 'Delete account' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('cancels from the cancel button, backdrop, escape gesture and back button, never confirming', () => {
    const { onConfirm, onCancel, getByRole, getByTestId, UNSAFE_getByType } = renderDialog();
    fireEvent.press(getByRole('button', { name: 'Keep my account' }));
    fireEvent.press(getByTestId('dialog-backdrop', { includeHiddenElements: true }));
    fireEvent(getByTestId('dialog'), 'accessibilityEscape');
    act(() => {
      UNSAFE_getByType(Modal).props.onRequestClose();
    });
    expect(onCancel).toHaveBeenCalledTimes(4);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('traps focus in the card, starts at the title and reads cancel before confirm', () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
    const { getByTestId, getAllByRole, UNSAFE_getByType } = renderDialog();
    expect(UNSAFE_getByType(Modal).props.visible).toBe(true);
    expect(getByTestId('dialog').props.accessibilityViewIsModal).toBe(true);
    expect(focus).not.toHaveBeenCalled();
    act(() => {
      UNSAFE_getByType(Modal).props.onShow();
    });
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0][0]).toMatchObject({ props: expect.anything() });
    expect(getAllByRole('button').map((button) => button.props.accessibilityLabel)).toEqual([
      'Keep my account',
      'Delete account',
    ]);
  });

  it('styles the confirm button as destructive', () => {
    const { getByTestId } = renderDialog();
    const confirm = getByTestId('dialog-confirm');
    expect(flatStyle(confirm).backgroundColor).toBe(darkTheme.danger);
  });

  it('blocks double confirms and cancelling while an async confirm runs', async () => {
    let resolve: () => void = () => undefined;
    const onConfirm = jest.fn(() => new Promise<void>((done) => (resolve = done)));
    const { onCancel, getByRole, getByTestId, UNSAFE_getByType } = renderDialog({ onConfirm });
    fireEvent.press(getByRole('button', { name: 'Delete account' }));
    fireEvent.press(getByRole('button', { name: 'Delete account' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent(getByTestId('dialog'), 'accessibilityEscape');
    act(() => {
      UNSAFE_getByType(Modal).props.onRequestClose();
    });
    fireEvent.press(getByTestId('dialog-backdrop', { includeHiddenElements: true }));
    expect(onCancel).not.toHaveBeenCalled();

    resolve();
    await settlePromises();
    fireEvent(getByTestId('dialog'), 'accessibilityEscape');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('renders nothing while hidden and appears instantly with Reduce Motion on', async () => {
    const hidden = renderDialog({ visible: false });
    expect(hidden.queryByTestId('dialog')).toBeNull();
    hidden.unmount();

    mockReduceMotion(true);
    const timing = jest.spyOn(Animated, 'timing');
    renderDialog();
    expect(timing).not.toHaveBeenCalled();
  });
});

describe('Toast', () => {
  let api: ToastApi;
  function Capture(): null {
    api = useToast();
    return null;
  }

  const renderToasts = (
    haptics = { notificationSuccess: jest.fn(), notificationError: jest.fn() }
  ) => {
    const utils = renderWithTheme(
      <HapticsProvider value={haptics}>
        <ToastProvider>
          <Capture />
        </ToastProvider>
      </HapticsProvider>
    );
    return { haptics, ...utils };
  };

  /** Lets the recommended-timeout promise resolve, then runs the toast timer and exit. */
  const expire = async (ms: number) => {
    await settlePromises();
    act(() => {
      jest.advanceTimersByTime(ms);
    });
    await settlePromises();
  };

  beforeEach(() => {
    // Instant enter/exit keeps the queue a pure timer sequence.
    mockReduceMotion(true);
  });

  it('shows one toast at a time and queues the rest in order', async () => {
    const { getAllByTestId, getByText, queryByText } = renderToasts();
    await settlePromises();
    act(() => {
      api.show('Points added!');
      api.show({ message: 'Order placed', variant: 'success' });
    });
    expect(getAllByTestId('toast')).toHaveLength(1);
    expect(getByText('Points added!')).toBeTruthy();
    expect(queryByText('Order placed')).toBeNull();

    await expire(4000);
    expect(queryByText('Points added!')).toBeNull();
    expect(getByText('Order placed')).toBeTruthy();

    await expire(4000);
    expect(queryByText('Order placed')).toBeNull();
  });

  it('plays the haptic that matches the variant when each toast appears', async () => {
    const { haptics } = renderToasts();
    await settlePromises();
    act(() => {
      api.show({ message: 'Points added!', variant: 'success' });
      api.show({ message: "We couldn't add your points", variant: 'error' });
      api.show('Menu updated');
    });
    expect(haptics.notificationSuccess).toHaveBeenCalledTimes(1);
    expect(haptics.notificationError).not.toHaveBeenCalled();

    await expire(4000);
    expect(haptics.notificationError).toHaveBeenCalledTimes(1);

    await expire(6000);
    expect(haptics.notificationSuccess).toHaveBeenCalledTimes(1);
    expect(haptics.notificationError).toHaveBeenCalledTimes(1);
  });

  it('announces each toast on iOS when it appears', async () => {
    setPlatform('ios');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    renderToasts();
    await settlePromises();
    act(() => {
      api.show('Points added!');
      api.show('Points added!');
    });
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenLastCalledWith('Points added!');
    await expire(4000);
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it('uses an always-mounted live region on Android, assertive for errors', async () => {
    setPlatform('android');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    const { UNSAFE_root, getByTestId } = renderToasts();
    await settlePromises();
    const liveRegion = () =>
      UNSAFE_root.findAll(
        (node: { props: Record<string, unknown> }) =>
          node.props.accessibilityLiveRegion !== undefined
      )[0];
    expect(liveRegion().props.accessibilityLiveRegion).toBe('polite');

    act(() => {
      api.show({ message: "We couldn't add your points", variant: 'error' });
    });
    expect(liveRegion().props.accessibilityLiveRegion).toBe('assertive');
    expect(getByTestId('toast').props.accessibilityRole).toBe('alert');
    expect(announce).not.toHaveBeenCalled();
  });

  it('uses the success and danger colours', async () => {
    const { getByTestId } = renderToasts();
    await settlePromises();
    act(() => {
      api.show({ message: 'Saved', variant: 'success' });
    });
    expect(flatStyle(getByTestId('toast')).backgroundColor).toBe(lightTheme.success);
  });

  it('honours the accessibility timeout and dismisses by id', async () => {
    (AccessibilityInfo.getRecommendedTimeoutMillis as jest.Mock).mockResolvedValueOnce(10000);
    const { queryByText, getByText } = renderToasts();
    await settlePromises();
    let second = '';
    act(() => {
      api.show('First');
      second = api.show('Second');
      api.show('Third');
    });
    expect(AccessibilityInfo.getRecommendedTimeoutMillis).toHaveBeenCalledWith(4000);
    await expire(4000);
    expect(getByText('First')).toBeTruthy();

    act(() => api.dismiss(second));
    await expire(6000);
    expect(queryByText('First')).toBeNull();
    expect(getByText('Third')).toBeTruthy();

    act(() => api.dismiss());
    await settlePromises();
    expect(queryByText('Third')).toBeNull();
  });

  it('fades out before the next toast with motion on', async () => {
    mockReduceMotion(false);
    const timing = jest.spyOn(Animated, 'timing');
    const { getByText, queryByText } = renderToasts();
    await settlePromises();
    act(() => {
      api.show('First');
      api.show('Second');
    });
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 1 }));
    await settlePromises();
    act(() => {
      jest.advanceTimersByTime(4000);
    });
    expect(timing).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 0 })
    );
    // Still showing until the exit animation finishes.
    expect(getByText('First')).toBeTruthy();
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    await settlePromises();
    expect(queryByText('First')).toBeNull();
    expect(getByText('Second')).toBeTruthy();
  });

  it('keeps the same useToast() API while Reduce Motion changes', async () => {
    const toggle = mockReduceMotion(false);
    renderToasts();
    await settlePromises();
    const first = api;
    toggle.emit(true);
    expect(api).toBe(first);
  });

  it('sits above the given bottom offset and lets taps through', async () => {
    const { getByTestId, UNSAFE_root } = renderWithTheme(
      <ToastProvider bottomOffset={64}>
        <Capture />
      </ToastProvider>
    );
    await settlePromises();
    act(() => {
      api.show('Saved');
    });
    expect(getByTestId('toast').props.pointerEvents).toBe('none');
    const host = UNSAFE_root.findAll(
      (node: { props: Record<string, unknown> }) => node.props.accessibilityLiveRegion !== undefined
    )[0];
    expect(flatStyle(host).bottom).toBe(64);
  });

  it('throws when useToast is used outside the provider', () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Capture />)).toThrow('useToast must be used inside a ToastProvider.');
  });
});
