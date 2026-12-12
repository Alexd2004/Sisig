/**
 * Empty-state illustrations (added in THEME-05).
 *
 * PLACEHOLDER ART. Original drawings from simple brand shapes, made for this
 * project; no third-party artwork (licences in docs/licences.md). Final art is
 * part of the open DSGN-01 decision. Every colour comes from the active theme,
 * so they work in light and dark mode. The EmptyState component that places
 * them is THEME-04's.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { graphicA11yProps } from '../imageA11y';
import { AppColors, useAppColors } from '../theme/hooks';

type Drawing = (colors: AppColors) => JSX.Element;

/** Shared backdrop: a muted disc. Drawings use a 160x160 grid. */
const backdrop = (c: AppColors): JSX.Element => (
  <Circle cx={80} cy={80} r={72} fill={c.surfaceMuted} />
);

const DRAWINGS = {
  /** Empty bag or cart. */
  emptyBag: (c) => (
    <>
      {backdrop(c)}
      <Path
        d="M58 64a22 22 0 0 1 44 0"
        fill="none"
        stroke={c.foregroundMuted}
        strokeWidth={6}
        strokeLinecap="round"
      />
      <Rect x={42} y={60} width={76} height={62} rx={10} fill={c.primary} />
      <Rect x={42} y={60} width={76} height={12} rx={6} fill={c.primaryPressed} />
    </>
  ),
  /** No past orders: a blank receipt. */
  noOrders: (c) => (
    <>
      {backdrop(c)}
      <Path
        d="M52 34h56v92l-9.3-7-9.3 7-9.4-7-9.3 7-9.4-7-9.3 7z"
        fill={c.surface}
        stroke={c.border}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <Path
        d="M64 56h32M64 72h32M64 88h18"
        stroke={c.foregroundMuted}
        strokeWidth={5}
        strokeLinecap="round"
      />
    </>
  ),
  /** No rewards yet: a points coin. */
  noRewards: (c) => (
    <>
      {backdrop(c)}
      <Circle cx={80} cy={80} r={40} fill={c.accent} />
      <Circle cx={80} cy={80} r={29} fill="none" stroke={c.accentForeground} strokeWidth={4} />
      <Path
        d="M72 96V64h10a9 9 0 0 1 0 18H72"
        fill="none"
        stroke={c.accentForeground}
        strokeWidth={6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  /** No search results: a magnifier. */
  noResults: (c) => (
    <>
      {backdrop(c)}
      <Circle cx={72} cy={72} r={28} fill={c.surface} stroke={c.primary} strokeWidth={8} />
      <Path d="M93 93l22 22" stroke={c.primary} strokeWidth={10} strokeLinecap="round" />
    </>
  ),
} satisfies Record<string, Drawing>;

export type IllustrationName = keyof typeof DRAWINGS;
export const ILLUSTRATION_NAMES = Object.keys(DRAWINGS) as IllustrationName[];

export interface IllustrationProps {
  name: IllustrationName;
  /** Width and height in pt. Defaults to 160. */
  size?: number;
  /** Decorative (hidden from screen readers) unless a label is given. */
  accessibilityLabel?: string;
  testID?: string;
}

export function Illustration({
  name,
  size = 160,
  accessibilityLabel,
  testID,
}: IllustrationProps): JSX.Element {
  const colors = useAppColors();
  return (
    <View
      testID={testID}
      style={{ width: size, height: size }}
      {...graphicA11yProps(accessibilityLabel)}
    >
      <Svg width={size} height={size} viewBox="0 0 160 160">
        {DRAWINGS[name](colors)}
      </Svg>
    </View>
  );
}
