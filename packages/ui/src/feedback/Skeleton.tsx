import React, { createContext, useContext, useEffect, useRef } from 'react';
import { Animated, DimensionValue, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { MIN_TOUCH_TARGET } from '../a11y';
import { Card } from '../components/Card';
import { AppColors, useThemedStyles } from '../theme/hooks';
import { useReduceMotion } from '../useReduceMotion';

/** One pulse half-cycle in ms. */
const PULSE_DURATION = 800;
const PULSE_LOW = 0.5;

/** Shares one pulse between the blocks of a layout so they fade together. */
const PulseContext = createContext<Animated.Value | null>(null);

/**
 * An opacity pulse (no moving shimmer) that loops while mounted. With Reduce
 * Motion on it never starts and the value stays at full opacity.
 */
function usePulse(): Animated.Value {
  const reduceMotion = useReduceMotion();
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(1);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: PULSE_LOW,
          duration: PULSE_DURATION,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, { toValue: 1, duration: PULSE_DURATION, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, pulse]);

  return pulse;
}

/** Props that hide a placeholder from screen readers on both platforms. */
const HIDDEN = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

export interface SkeletonProps {
  /** Defaults to '100%'. */
  width?: DimensionValue;
  /** Defaults to 16. */
  height?: number;
  /** Corner radius. Defaults to 6. */
  radius?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * A single placeholder block. Hidden from screen readers: the screen says it
 * is loading in its own words (for example with Spinner or a busy state).
 */
export function Skeleton({
  width = '100%',
  height = 16,
  radius = 6,
  style,
  testID,
}: SkeletonProps): JSX.Element {
  const shared = useContext(PulseContext);
  const block = { width, height, radius, style, testID };
  // Inside a SkeletonLayout every block uses the layout's pulse; only a
  // standalone block runs its own (and its own Reduce Motion check).
  return shared ? <SkeletonBlock {...block} opacity={shared} /> : <StandaloneSkeleton {...block} />;
}

interface BlockProps {
  width: DimensionValue;
  height: number;
  radius: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

function StandaloneSkeleton(props: BlockProps): JSX.Element {
  const pulse = usePulse();
  return <SkeletonBlock {...props} opacity={pulse} />;
}

function SkeletonBlock({
  width,
  height,
  radius,
  opacity,
  style,
  testID,
}: BlockProps & { opacity: Animated.Value }): JSX.Element {
  const styles = useThemedStyles(createStyles);
  return (
    <Animated.View
      testID={testID}
      {...HIDDEN}
      style={[styles.block, { width, height, borderRadius: radius, opacity }, style]}
    />
  );
}

export type SkeletonLayoutVariant = 'list' | 'card' | 'detail';

export interface SkeletonLayoutProps {
  /** `list` matches ListItem rows, `card` matches Card, `detail` a detail screen. */
  variant: SkeletonLayoutVariant;
  /** Rows (list) or cards (card) to draw. Defaults to 3 and 2. Ignored for detail. */
  count?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Placeholder shaped like the content it stands in for, so the screen does not
 * jump when data arrives. Blocks pulse together and stay still when Reduce
 * Motion is on. The whole layout is hidden from screen readers.
 */
export function SkeletonLayout({
  variant,
  count,
  style,
  testID,
}: SkeletonLayoutProps): JSX.Element {
  const styles = useThemedStyles(createStyles);
  const pulse = usePulse();
  const rows = Array.from({ length: count ?? (variant === 'list' ? 3 : 2) }, (_, i) => i);

  let content: React.ReactNode;
  if (variant === 'list') {
    content = rows.map((row) => (
      <View key={row} style={styles.listRow}>
        <Skeleton width={40} height={40} radius={20} />
        <View style={styles.listText}>
          <Skeleton width="60%" height={16} />
          <Skeleton width="40%" height={12} style={styles.gapSmall} />
        </View>
      </View>
    ));
  } else if (variant === 'card') {
    content = rows.map((row) => (
      <Card key={row} style={row > 0 ? styles.gapLarge : undefined}>
        <Skeleton height={120} radius={8} />
        <Skeleton width="70%" height={18} style={styles.gapMedium} />
        <Skeleton width="40%" height={12} style={styles.gapSmall} />
      </Card>
    ));
  } else {
    content = (
      <View style={styles.detail}>
        <Skeleton height={200} radius={12} />
        <Skeleton width="70%" height={28} style={styles.gapLarge} />
        <Skeleton height={14} style={styles.gapMedium} />
        <Skeleton height={14} style={styles.gapSmall} />
        <Skeleton width="80%" height={14} style={styles.gapSmall} />
      </View>
    );
  }

  return (
    <PulseContext.Provider value={pulse}>
      <View testID={testID} {...HIDDEN} style={style}>
        {content}
      </View>
    </PulseContext.Provider>
  );
}

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    block: {
      backgroundColor: colors.border,
    },
    // Matches ListItem: 44pt minimum, 12/16 padding.
    listRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: MIN_TOUCH_TARGET,
      paddingVertical: 12,
      paddingHorizontal: 16,
      backgroundColor: colors.surface,
    },
    listText: {
      flex: 1,
      marginLeft: 12,
    },
    detail: {
      padding: 16,
    },
    gapSmall: {
      marginTop: 8,
    },
    gapMedium: {
      marginTop: 12,
    },
    gapLarge: {
      marginTop: 16,
    },
  });
