import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityActionEvent,
  Animated,
  Dimensions,
  Keyboard,
  KeyboardEvent,
  LayoutChangeEvent,
  Modal,
  PanResponder,
  Platform,
  StyleSheet,
  Text as RNText,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../Button';
import { Heading } from '../components/Heading';
import { AppColors, useThemedStyles } from '../theme/hooks';
import { useReduceMotion } from '../useReduceMotion';
import { Backdrop, OVERLAY_DURATION, useFocusOnShow } from './shared';
import { resolveRelease, snapHeights } from './sheetMath';

const DEFAULT_SNAP_POINTS: readonly number[] = [0.5, 0.9];

export interface SheetProps {
  visible: boolean;
  /**
   * Called when the user asks to close the sheet: the Close button, a drag
   * down past the lowest snap point, a tap on the backdrop, the screen-reader
   * escape gesture (iOS) or the back button (Android). Set `visible` to false.
   */
  onClose: () => void;
  /** Visible title, also where screen-reader focus lands when the sheet opens. */
  title: string;
  children: React.ReactNode;
  /**
   * Heights the sheet rests at, as fractions (0, 1] of the space below the top
   * safe-area inset (and above the keyboard). They are sorted from lowest to
   * highest, and points that come out at the same height are merged, so pass
   * them ascending and distinct. Defaults to [0.5, 0.9].
   */
  snapPoints?: readonly number[];
  /** Index into the ascending snap points the sheet opens at. Defaults to 0 (the lowest). */
  initialSnapIndex?: number;
  /** Called with the new index (into the ascending snap points) after a snap change. */
  onSnapChange?: (index: number) => void;
  /** Action area pinned to the bottom of the sheet, for example a 'Redeem 500 pts' Button. */
  footer?: React.ReactNode;
  /** Label of the Close button. Defaults to 'Close'. */
  closeLabel?: string;
  testID?: string;
}

/**
 * How much of the window the keyboard covers on iOS, including frame changes
 * such as the QuickType bar or an undocked or hardware keyboard. Android needs
 * no help: the Modal window resizes for the keyboard itself (adjustResize), and
 * Sheet measures its container. Both need a device check (see the PR).
 */
function useIosKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'ios') {
      return undefined;
    }
    const show = Keyboard.addListener('keyboardWillChangeFrame', (event: KeyboardEvent) =>
      setHeight(Math.max(0, Dimensions.get('window').height - event.endCoordinates.screenY))
    );
    const hide = Keyboard.addListener('keyboardWillHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

const clampIndex = (index: number, count: number): number =>
  Math.min(Math.max(index, 0), Math.max(count - 1, 0));

/**
 * Bottom sheet for short tasks over the current screen, such as item options
 * or a redeem confirmation.
 *
 * - Snap points: drag the handle or header between heights. Screen-reader
 *   users adjust the handle (swipe up/down) to reach the same heights.
 * - Dismiss: drag down past the lowest snap point, tap the backdrop, press
 *   Close, use the escape gesture (VoiceOver two-finger scrub) or the Android
 *   back button.
 * - Keyboard: the sheet sits above the keyboard and shrinks to fit.
 * - Reduced motion: opens, snaps and closes without sliding.
 *
 * Screen readers stay inside the sheet while it is open (a Modal window, plus
 * accessibilityViewIsModal for VoiceOver) and focus starts at the title.
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  snapPoints = DEFAULT_SNAP_POINTS,
  initialSnapIndex = 0,
  onSnapChange,
  footer,
  closeLabel = 'Close',
  testID,
}: SheetProps): JSX.Element | null {
  const styles = useThemedStyles(createStyles);
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const windowSize = useWindowDimensions();
  const keyboardHeight = useIosKeyboardHeight();
  // Android's (non-translucent) Modal window already starts below the status bar.
  const topInset = Platform.OS === 'ios' ? insets.top : 0;
  const [measured, setMeasured] = useState<number | undefined>(undefined);
  const available = measured ?? windowSize.height - topInset - keyboardHeight;
  const heights = useMemo(() => snapHeights(snapPoints, available), [snapPoints, available]);
  const maxHeight = heights[heights.length - 1] ?? 0;
  const bottomInset = keyboardHeight > 0 ? 0 : insets.bottom;

  const [snapIndex, setSnapIndex] = useState(() => clampIndex(initialSnapIndex, heights.length));
  const index = clampIndex(snapIndex, heights.length);
  const height = heights[index] ?? 0;
  // Extra panel below the visible area, so dragging up never shows a gap.
  const overdrag = maxHeight - height;

  // The Modal stays mounted through the exit animation.
  const [mounted, setMounted] = useState(visible);
  const translateY = useRef(new Animated.Value(windowSize.height)).current;
  const backdrop = useRef(new Animated.Value(0)).current;
  const titleRef = useRef<RNText>(null);
  const focusTitle = useFocusOnShow(titleRef);
  const firstRun = useRef(true);

  const animate = useCallback(
    (toY: number, toBackdrop: number, done?: () => void) => {
      if (reduceMotion) {
        translateY.setValue(toY);
        backdrop.setValue(toBackdrop);
        done?.();
        return;
      }
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: toY,
          duration: OVERLAY_DURATION,
          useNativeDriver: true,
        }),
        Animated.timing(backdrop, {
          toValue: toBackdrop,
          duration: OVERLAY_DURATION,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          done?.();
        }
      });
    },
    [reduceMotion, translateY, backdrop]
  );

  useEffect(() => {
    if (visible) {
      setSnapIndex(clampIndex(initialSnapIndex, heights.length));
      if (!mounted) {
        // A fresh open slides up from off-screen; reopening mid-close reverses from where it is.
        translateY.setValue(windowSize.height);
        backdrop.setValue(0);
      } else if (!firstRun.current) {
        // Reopened mid-close: the Modal never closed, so onShow will not fire again.
        focusTitle();
      }
      setMounted(true);
      animate(0, 1);
    } else {
      animate(windowSize.height, 0, () => setMounted(false));
    }
    firstRun.current = false;
    // Only open and close transitions run here; snapping animates on release.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // A snap waiting to settle: the visible height where the finger let go. The
  // offset is applied in a layout effect, in the same commit as the new panel
  // height, so the panel does not jump for a frame before it animates.
  const [settle, setSettle] = useState<{ from: number } | undefined>(undefined);
  useLayoutEffect(() => {
    if (settle) {
      translateY.setValue(height - settle.from);
      animate(0, 1);
    }
    // Runs once per settle request; height is the new snap's height in that commit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settle]);

  const changeSnap = useCallback(
    (next: number, releasedHeight: number) => {
      setSnapIndex(next);
      setSettle({ from: releasedHeight });
      if (next !== index) {
        onSnapChange?.(next);
      }
    },
    [index, onSnapChange]
  );

  // The pan handlers are created once, so they read the latest values from a ref.
  const latest = useRef({ heights, index, height, overdrag, onClose, changeSnap });
  latest.current = { heights, index, height, overdrag, onClose, changeSnap };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // Claim vertical drags only, so taps still reach the Close button.
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dy) > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_, gesture) => {
          translateY.setValue(Math.max(-latest.current.overdrag, gesture.dy));
        },
        onPanResponderRelease: (_, gesture) => {
          const current = latest.current;
          const dy = Math.max(-current.overdrag, gesture.dy);
          const release = resolveRelease({
            heights: current.heights,
            index: current.index,
            dy,
            vy: gesture.vy,
          });
          if (release.type === 'dismiss') {
            current.onClose();
            // Spring back in case the parent keeps it open (for example to confirm
            // discarding changes); a close animation overrides this.
            current.changeSnap(current.index, current.height - dy);
          } else {
            current.changeSnap(release.index, current.height - dy);
          }
        },
        onPanResponderTerminate: (_, gesture) => {
          // Another responder took the gesture: ease back from where the finger was.
          const current = latest.current;
          current.changeSnap(
            current.index,
            current.height - Math.max(-current.overdrag, gesture.dy)
          );
        },
      }),
    [translateY]
  );

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    const step = event.nativeEvent.actionName === 'increment' ? 1 : -1;
    const next = clampIndex(index + step, heights.length);
    if (next !== index) {
      changeSnap(next, height);
    }
  };

  const onRootLayout = (event: LayoutChangeEvent) => {
    setMeasured(event.nativeEvent.layout.height);
  };

  if (!mounted) {
    return null;
  }

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} onShow={focusTitle}>
      <View
        style={[
          styles.root,
          { paddingTop: topInset, paddingBottom: Platform.OS === 'ios' ? keyboardHeight : 0 },
        ]}
      >
        <Backdrop
          opacity={backdrop}
          onPress={onClose}
          testID={testID ? `${testID}-backdrop` : undefined}
        />
        <View style={styles.fill} onLayout={onRootLayout} pointerEvents="box-none">
          <Animated.View
            testID={testID}
            accessibilityViewIsModal
            onAccessibilityEscape={onClose}
            style={[
              styles.panel,
              {
                height: height + overdrag + bottomInset,
                marginBottom: -overdrag,
                paddingBottom: overdrag + bottomInset,
                transform: [{ translateY }],
              },
            ]}
          >
            <View {...panResponder.panHandlers}>
              {heights.length > 1 ? (
                <View
                  testID={testID ? `${testID}-handle` : undefined}
                  accessible
                  accessibilityRole="adjustable"
                  accessibilityLabel="Sheet height"
                  accessibilityHint="Swipe up or down to resize"
                  accessibilityValue={{ text: `${index + 1} of ${heights.length}` }}
                  accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                  onAccessibilityAction={onAccessibilityAction}
                  style={styles.handleArea}
                >
                  <View style={styles.handle} />
                </View>
              ) : (
                <View style={styles.handleArea}>
                  <View style={styles.handle} />
                </View>
              )}
              <View style={styles.header}>
                <Heading ref={titleRef} level={3} style={styles.title}>
                  {title}
                </Heading>
                <Button variant="ghost" title={closeLabel} onPress={onClose} />
              </View>
            </View>
            <View style={styles.body}>{children}</View>
            {footer != null && footer !== false && <View style={styles.footer}>{footer}</View>}
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
    },
    fill: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    panel: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      overflow: 'hidden',
    },
    handleArea: {
      alignItems: 'center',
      justifyContent: 'center',
      height: 24,
    },
    handle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.foregroundMuted,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 16,
      paddingRight: 8,
      paddingBottom: 8,
    },
    title: {
      flex: 1,
    },
    body: {
      flex: 1,
      paddingHorizontal: 16,
    },
    footer: {
      padding: 16,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
  });
