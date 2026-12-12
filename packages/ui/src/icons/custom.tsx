/**
 * Custom food and loyalty icons.
 *
 * PLACEHOLDER ART. The final brand icons are an open owner decision (DSGN-01).
 * These are original drawings made from basic shapes for this project, on Lucide's
 * 24x24 grid with round caps so they sit well next to the Lucide set. No
 * third-party artwork is copied. To drop in the final art, replace a glyph's
 * body with the delivered SVG paths and keep its GlyphProps signature: stroke
 * (and any fill) must come from the `color` prop, never a hex literal.
 */
import React from 'react';
import { Circle, Path, Rect } from 'react-native-svg';
import { GlyphProps, GlyphSvg } from './glyph';

/** PLACEHOLDER (DSGN-01): a sizzling plate seen from above. */
export function SisigPlateGlyph(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Circle cx={12} cy={12} r={10} />
      <Circle cx={12} cy={12} r={6} />
      <Path d="M10 10.5h1.5M12.5 13.5H14M10 14l1-1" />
    </GlyphSvg>
  );
}

/** PLACEHOLDER (DSGN-01): a bowl with a dome of rice and steam. */
export function RiceBowlGlyph(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="M3 13h18a9 7 0 0 1-18 0z" />
      <Path d="M6.5 13a5.5 4.5 0 0 1 11 0" />
      <Path d="M10 3.5v2M14 3.5v2M9 22h6" />
    </GlyphSvg>
  );
}

/** PLACEHOLDER (DSGN-01): a loyalty points coin marked with a P. */
export function PointsCoinGlyph(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Circle cx={12} cy={12} r={10} />
      <Circle cx={12} cy={12} r={7} />
      <Path d="M10.5 16V8h2.5a2 2 0 0 1 0 4h-2.5" />
    </GlyphSvg>
  );
}

/** PLACEHOLDER (DSGN-01): a QR code (three finder squares and modules). */
export function QrGlyph(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Rect x={3} y={3} width={7} height={7} rx={1} />
      <Rect x={14} y={3} width={7} height={7} rx={1} />
      <Rect x={3} y={14} width={7} height={7} rx={1} />
      <Path d="M14 14h3M21 14v3M14 17.5V21h3.5M21 21h.01M6.5 6.5h.01M17.5 6.5h.01M6.5 17.5h.01" />
    </GlyphSvg>
  );
}

/** PLACEHOLDER (DSGN-01): a till receipt with a torn bottom edge. */
export function ReceiptGlyph(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z" />
      <Path d="M9 8h6M9 12h6M9 16h3" />
    </GlyphSvg>
  );
}

/** PLACEHOLDER (DSGN-01): a delivery bike with a box on the back. */
export function DeliveryBikeGlyph(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Circle cx={5.5} cy={17.5} r={3.5} />
      <Circle cx={18.5} cy={17.5} r={3.5} />
      <Path d="M5.5 17.5 9 11h6l3.5 6.5M15 11l-1.5-4H11" />
      <Rect x={2} y={5} width={6} height={5} rx={1} />
    </GlyphSvg>
  );
}
