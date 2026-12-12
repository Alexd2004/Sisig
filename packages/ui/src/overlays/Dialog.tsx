import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Modal, StyleSheet, Text as RNText, View } from 'react-native';
import { Button } from '../Button';
import { Text } from '../Text';
import { Heading } from '../components/Heading';
import { AppColors, useThemedStyles } from '../theme/hooks';
import { useReduceMotion } from '../useReduceMotion';
import { isThenable, PressHandler } from '../usePressGuard';
import { Backdrop, OVERLAY_DURATION, useFocusOnShow } from './shared';

export interface DialogProps {
  visible: boolean;
  /** States the action as a question, for example 'Delete your account?'. */
  title: string;
  /** What happens and whether it can be undone. */
  body: string;
  /**
   * Verb-first label naming the action, for example 'Delete account' or
   * 'Cancel order'. Never 'OK' or 'Confirm'.
   */
  confirmLabel: string;
  /** Label for backing out, for example 'Keep my account'. */
  cancelLabel: string;
  /**
   * Runs only when the confirm button is pressed. If it returns a promise, the
   * button shows its loading state and the dialog cannot be cancelled until it
   * settles. The caller hides the dialog (visible=false) when done.
   */
  onConfirm: PressHandler;
  /** Called by the cancel button, a backdrop tap, the escape gesture (iOS) or back (Android). */
  onCancel: () => void;
  testID?: string;
}

/**
 * Confirmation for destructive actions such as deleting an account or
 * cancelling an order.
 *
 * - Explicit confirmation: only the confirm button runs `onConfirm`. Every
 *   other way out (cancel, backdrop, escape gesture, back button) cancels, and
 *   the confirm button is guarded against double presses.
 * - Focus trap: the dialog is a Modal window, so TalkBack and VoiceOver cannot
 *   reach the screen behind it; the card also sets accessibilityViewIsModal
 *   for VoiceOver. Focus starts at the title, never on the destructive button,
 *   and the cancel button comes before it in reading order.
 * - Reduced motion: appears and disappears without fading or scaling.
 */
export function Dialog({
  visible,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  testID,
}: DialogProps): JSX.Element | null {
  const styles = useThemedStyles(createStyles);
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current;
  const titleRef = useRef<RNText>(null);
  const focusTitle = useFocusOnShow(titleRef);
  const firstRun = useRef(true);
  const scale = useMemo(
    () => progress.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] }),
    [progress]
  );

  // While an async confirm is running, the dialog cannot be cancelled.
  const [confirming, setConfirming] = useState(false);
  const handleConfirm = useCallback(() => {
    const result = onConfirm();
    if (isThenable(result)) {
      setConfirming(true);
      return Promise.resolve(result).finally(() => setConfirming(false));
    }
    return result;
  }, [onConfirm]);
  const cancel = useCallback(() => {
    if (!confirming) {
      onCancel();
    }
  }, [confirming, onCancel]);

  useEffect(() => {
    if (visible) {
      if (mounted && !firstRun.current) {
        // Reopened mid-close: the Modal never closed, so onShow will not fire again.
        focusTitle();
      }
      setMounted(true);
    }
    firstRun.current = false;
    if (reduceMotion) {
      progress.setValue(visible ? 1 : 0);
      if (!visible) {
        setMounted(false);
      }
      return;
    }
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: OVERLAY_DURATION,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !visible) {
        setMounted(false);
      }
    });
    // Only open and close transitions run here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!mounted) {
    return null;
  }

  return (
    <Modal transparent visible animationType="none" onRequestClose={cancel} onShow={focusTitle}>
      <View style={styles.root}>
        <Backdrop
          opacity={progress}
          onPress={cancel}
          testID={testID ? `${testID}-backdrop` : undefined}
        />
        <Animated.View
          testID={testID}
          accessibilityViewIsModal
          onAccessibilityEscape={cancel}
          style={[styles.card, { opacity: progress, transform: [{ scale }] }]}
        >
          <Heading ref={titleRef} level={3}>
            {title}
          </Heading>
          <Text tone="muted" style={styles.body}>
            {body}
          </Text>
          <View style={styles.actions}>
            <Button
              variant="secondary"
              title={cancelLabel}
              onPress={cancel}
              disabled={confirming}
              testID={testID ? `${testID}-cancel` : undefined}
            />
            <Button
              variant="destructive"
              title={confirmLabel}
              onPress={handleConfirm}
              style={styles.confirm}
              testID={testID ? `${testID}-confirm` : undefined}
            />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    card: {
      width: '100%',
      maxWidth: 400,
      padding: 24,
      borderRadius: 16,
      backgroundColor: colors.surface,
    },
    body: {
      marginTop: 8,
    },
    actions: {
      marginTop: 24,
    },
    confirm: {
      marginTop: 12,
    },
  });
