import React from 'react';
import Svg from 'react-native-svg';

/**
 * What every icon in the registry renders with. The Lucide glyphs (lucide.tsx)
 * and the custom glyphs (custom.tsx) share this shape, so swapping a placeholder
 * for final art never changes callers.
 */
export interface GlyphProps {
  /** Width and height in pt. */
  size: number;
  /** A resolved colour value (Icon resolves the semantic token before rendering). */
  color: string;
  strokeWidth: number;
}

export type Glyph = (props: GlyphProps) => JSX.Element | null;

/**
 * Lucide's drawing conventions: a 24x24 grid, no fill, round caps and joins,
 * everything stroked in `color`. Child shapes inherit the stroke.
 */
export function GlyphSvg({
  size,
  color,
  strokeWidth,
  children,
}: GlyphProps & { children: React.ReactNode }): JSX.Element {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </Svg>
  );
}
