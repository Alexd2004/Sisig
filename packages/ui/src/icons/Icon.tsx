import React from 'react';
import { View } from 'react-native';
import { graphicA11yProps } from '../imageA11y';
import type { SemanticToken } from '../theme/brand';
import { useAppColors } from '../theme/hooks';
import { ICONS, IconName } from './registry';

/** Named icon sizes in pt. */
export const ICON_SIZES = { sm: 16, md: 20, lg: 24, xl: 32 } as const;
export type IconSize = keyof typeof ICON_SIZES;

export interface IconProps {
  name: IconName;
  /** A named size or pt. Defaults to `lg` (24). */
  size?: IconSize | number;
  /** Semantic theme colour (never a raw colour). Defaults to `foreground`. */
  color?: SemanticToken;
  /** Defaults to 2, Lucide's stroke. */
  strokeWidth?: number;
  /**
   * Give a label only when the icon alone carries meaning. Without one the icon
   * is decorative and hidden from screen readers (the usual case: icons inside a
   * labelled button, list row or tab).
   */
  accessibilityLabel?: string;
  testID?: string;
}

/** Renders a Lucide or custom icon from the registry in a semantic theme colour. */
export function Icon({
  name,
  size = 'lg',
  color = 'foreground',
  strokeWidth = 2,
  accessibilityLabel,
  testID,
}: IconProps): JSX.Element {
  const colors = useAppColors();
  const Glyph = ICONS[name];
  const pt = typeof size === 'number' ? size : ICON_SIZES[size];

  return (
    <View
      testID={testID}
      style={{ width: pt, height: pt }}
      {...graphicA11yProps(accessibilityLabel)}
    >
      <Glyph size={pt} color={colors[color]} strokeWidth={strokeWidth} />
    </View>
  );
}
