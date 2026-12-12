import React, { useCallback } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text as RNText } from 'react-native';
import { useAppColors } from '../theme/hooks';

/** Enter and exit duration (ms) for overlays. Reduced motion skips it. */
export const OVERLAY_DURATION = 220;

interface BackdropProps {
  /** 0 is clear, 1 is the full scrim. */
  opacity: Animated.Value;
  onPress: () => void;
  testID?: string;
}

/**
 * The translucent scrim behind Sheet and Dialog. Tapping it is a pointer
 * shortcut only, so it is hidden from screen readers: they close the overlay
 * with its visible button, the escape gesture (iOS) or the back button (Android).
 */
export function Backdrop({ opacity, onPress, testID }: BackdropProps): JSX.Element {
  const colors = useAppColors();
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Pressable
        testID={testID}
        accessible={false}
        style={StyleSheet.absoluteFill}
        onPress={onPress}
      />
    </Animated.View>
  );
}

/**
 * Returns an `onShow` handler for a Modal that moves screen-reader focus to
 * `target`, so VoiceOver and TalkBack start reading inside the overlay (at its
 * title) rather than wherever focus was on the screen behind. Modal's onShow
 * fires once the window is presented, which is when a focus event is honoured.
 */
export function useFocusOnShow(target: React.RefObject<RNText>): () => void {
  return useCallback(() => {
    if (target.current) {
      AccessibilityInfo.sendAccessibilityEvent(target.current, 'focus');
    }
  }, [target]);
}
