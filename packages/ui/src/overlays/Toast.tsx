import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../Text';
import { useHaptics } from '../haptics/HapticsProvider';
import { AppColors, useThemedStyles } from '../theme/hooks';
import { useReduceMotion } from '../useReduceMotion';
import { OVERLAY_DURATION } from './shared';

export type ToastVariant = 'success' | 'error' | 'info';

export interface ToastOptions {
  /** Short, complete sentence, for example 'Points added!'. */
  message: string;
  /** Defaults to `info`. `success` and `error` also play the matching haptic. */
  variant?: ToastVariant;
  /** How long it stays up in ms. Defaults to 4000 (6000 for errors). */
  durationMs?: number;
}

export interface ToastApi {
  /** Queues a toast and returns its id. A plain string is an `info` toast. */
  show(options: ToastOptions | string): string;
  /** Hides the toast with this id (or the visible one) and removes it from the queue. */
  dismiss(id?: string): void;
}

interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
  durationMs: number;
}

const DEFAULT_DURATION = 4000;
const ERROR_DURATION = 6000;
const OFFSET = 24;

const ToastContext = createContext<ToastApi | null>(null);

export interface ToastProviderProps {
  children: React.ReactNode;
  /**
   * Extra space in pt between the toast and the bottom safe-area inset, for
   * example the tab bar height so toasts sit above it. Defaults to 16.
   */
  bottomOffset?: number;
}

/**
 * Shows toasts one at a time at the bottom of the screen. Toasts queue in the
 * order they were shown, so they never overlap.
 *
 * When a toast appears it is announced to screen readers (an always-mounted
 * live region for TalkBack, assertive for errors; announceForAccessibility for
 * VoiceOver) and success/error toasts play the matching haptic. The time on
 * screen honours Android's accessibility timeout setting. With reduced motion
 * toasts appear and disappear without sliding.
 *
 * Mount once near the app root, inside the SafeAreaProvider and theme. A toast
 * renders under an open Modal (Sheet or Dialog), so show it after closing one.
 */
export function ToastProvider({ children, bottomOffset = 16 }: ToastProviderProps): JSX.Element {
  const styles = useThemedStyles(createStyles);
  const haptics = useHaptics();
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const [queue, setQueue] = useState<ToastItem[]>([]);
  const progress = useRef(new Animated.Value(0)).current;
  const current = queue[0];
  // Latest values for the callbacks below, which are created once so the
  // useToast() API keeps the same identity for the provider's lifetime.
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  const leavingRef = useRef<string | undefined>(undefined);
  const nextId = useRef(0);

  const remove = useCallback((id: string) => {
    leavingRef.current = undefined;
    setQueue((items) => items.filter((item) => item.id !== id));
  }, []);

  /** Animates the visible toast out, then removes it so the next one shows. */
  const hide = useCallback(
    (id: string) => {
      if (leavingRef.current === id || queueRef.current[0]?.id !== id) {
        return;
      }
      leavingRef.current = id;
      if (reduceMotionRef.current) {
        progress.setValue(0);
        remove(id);
        return;
      }
      Animated.timing(progress, {
        toValue: 0,
        duration: OVERLAY_DURATION,
        useNativeDriver: true,
      }).start(() => remove(id));
    },
    [progress, remove]
  );

  // A toast becomes current: haptic, announce, animate in, start its timer.
  useEffect(() => {
    if (!current) {
      return undefined;
    }
    if (current.variant === 'success') {
      haptics.notificationSuccess();
    } else if (current.variant === 'error') {
      haptics.notificationError();
    }
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(current.message);
    }
    if (reduceMotion) {
      progress.setValue(1);
    } else {
      progress.setValue(0);
      Animated.timing(progress, {
        toValue: 1,
        duration: OVERLAY_DURATION,
        useNativeDriver: true,
      }).start();
    }

    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startTimer = (ms: number) => {
      if (active) {
        timer = setTimeout(() => hide(current.id), ms);
      }
    };
    Promise.resolve(AccessibilityInfo.getRecommendedTimeoutMillis(current.durationMs))
      .then((ms) => startTimer(typeof ms === 'number' && ms > 0 ? ms : current.durationMs))
      .catch(() => startTimer(current.durationMs));
    return () => {
      active = false;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
    // Runs once per toast; haptics and motion are read when it appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  const api = useMemo<ToastApi>(
    () => ({
      show(options) {
        const {
          message,
          variant = 'info',
          durationMs,
        } = typeof options === 'string' ? { message: options } : options;
        nextId.current += 1;
        const id = `toast-${nextId.current}`;
        const item: ToastItem = {
          id,
          message,
          variant,
          durationMs: durationMs ?? (variant === 'error' ? ERROR_DURATION : DEFAULT_DURATION),
        };
        setQueue((items) => [...items, item]);
        return id;
      },
      dismiss(id) {
        const target = id ?? queueRef.current[0]?.id;
        if (target === undefined) {
          return;
        }
        if (queueRef.current[0]?.id === target) {
          hide(target);
        } else {
          setQueue((items) => items.filter((item) => item.id !== target));
        }
      },
    }),
    [hide]
  );

  const translateY = useMemo(
    () => progress.interpolate({ inputRange: [0, 1], outputRange: [OFFSET, 0] }),
    [progress]
  );
  const variant = current ? styles[current.variant] : undefined;
  const variantText = current ? styles[`${current.variant}Text`] : undefined;

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* Always mounted so TalkBack's live region exists before a toast appears. */}
      <View
        pointerEvents="box-none"
        accessibilityLiveRegion={current?.variant === 'error' ? 'assertive' : 'polite'}
        style={[styles.host, { bottom: insets.bottom + bottomOffset }]}
      >
        {current && (
          <Animated.View
            key={current.id}
            testID="toast"
            // Toasts have no actions, so taps pass through to the screen below.
            pointerEvents="none"
            accessible
            accessibilityRole={current.variant === 'error' ? 'alert' : 'text'}
            accessibilityLabel={current.message}
            style={[
              styles.toast,
              variant,
              {
                opacity: progress,
                transform: [{ translateY: reduceMotion ? 0 : translateY }],
              },
            ]}
          >
            <Text style={variantText}>{current.message}</Text>
          </Animated.View>
        )}
      </View>
    </ToastContext.Provider>
  );
}

/** Shows and dismisses toasts. Must be used inside ToastProvider. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) {
    throw new Error('useToast must be used inside a ToastProvider.');
  }
  return api;
}

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    host: {
      position: 'absolute',
      left: 16,
      right: 16,
      alignItems: 'center',
    },
    toast: {
      width: '100%',
      maxWidth: 480,
      paddingVertical: 12,
      paddingHorizontal: 16,
      borderRadius: 12,
    },
    success: { backgroundColor: colors.success },
    successText: { color: colors.successForeground },
    error: { backgroundColor: colors.danger },
    errorText: { color: colors.dangerForeground },
    info: { backgroundColor: colors.foreground },
    infoText: { color: colors.background },
  });
