import React from 'react';
import { ActivityIndicator, StyleProp, ViewStyle } from 'react-native';
import { useAppColors } from '../theme/hooks';

export interface SpinnerProps {
  /** Defaults to `small`. */
  size?: 'small' | 'large';
  /** `primary` (default) or `muted`. */
  tone?: 'primary' | 'muted';
  /** Spoken label. Defaults to 'Loading'. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Themed activity indicator for waits between about one second and the point
 * where a SkeletonLayout fits better. Announced as a busy progress indicator.
 * The OS draws it, and it keeps spinning with Reduce Motion on (it is the
 * system's own loading indicator).
 */
export function Spinner({
  size = 'small',
  tone = 'primary',
  accessibilityLabel = 'Loading',
  style,
  testID,
}: SpinnerProps): JSX.Element {
  const colors = useAppColors();
  return (
    <ActivityIndicator
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy: true }}
      size={size}
      color={tone === 'muted' ? colors.foregroundMuted : colors.primary}
      style={style}
    />
  );
}
