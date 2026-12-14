/**
 * Base icons from Lucide (https://lucide.dev), ISC licence; icons derived from
 * Feather are also MIT (Cole Bemis). See docs/licences.md.
 *
 * The shapes were copied from the components in @tamagui/lucide-icons 1.144.4
 * (stroke attributes dropped; GlyphSvg sets them). The package is not
 * imported at runtime: it exports ~1,760 icons from one
 * barrel, Metro (Expo SDK 51) neither tree-shakes nor resolves its per-icon
 * `exports` entries, and importing it grew the Android bundle from 4.1 MB to
 * 7.4 MB. To add an icon, copy the child elements of its SVG from lucide.dev
 * into a new function here (drop the stroke attributes; GlyphSvg sets them),
 * register it in registry.ts, and list it in docs/licences.md.
 *
 * ---------------------------------------------------------------------------
 * Lucide licence (ISC). Copyright (c) Lucide Icons and Contributors.
 *
 * Permission to use, copy, modify, and/or distribute this software for any
 * purpose with or without fee is hereby granted, provided that the above
 * copyright notice and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
 * WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY
 * SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER
 * RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF
 * CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN
 * CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
 *
 * Icons derived from Feather (MIT). Copyright (c) 2013-present Cole Bemis.
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to
 * deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
 * sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions: The above copyright
 * notice and this permission notice shall be included in all copies or
 * substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
 * WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED
 * TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE
 * FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
 * TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR
 * THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
import React from 'react';
import { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';
import { GlyphProps, GlyphSvg } from './glyph';

/** Lucide `home`. */
export function LucideHome(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <Polyline points="9 22 9 12 15 12 15 22" />
    </GlyphSvg>
  );
}

/** Lucide `utensils-crossed`. */
export function LucideUtensilsCrossed(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="m16 2-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8" />
      <Path d="M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6l7.3 7.3c.7.7 2 .7 2.8 0L15 15Zm0 0 7 7" />
      <Path d="m2.1 21.8 6.4-6.3" />
      <Path d="m19 5-7 7" />
    </GlyphSvg>
  );
}

/** Lucide `gift`. */
export function LucideGift(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Rect x="3" y="8" width="18" height="4" rx="1" />
      <Path d="M12 8v13" />
      <Path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
      <Path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
    </GlyphSvg>
  );
}

/** Lucide `menu`. */
export function LucideMenu(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="M4 12h16" />
      <Path d="M4 18h16" />
      <Path d="M4 6h16" />
    </GlyphSvg>
  );
}

/** Lucide `shopping-bag`. */
export function LucideShoppingBag(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
      <Path d="M3 6h18" />
      <Path d="M16 10a4 4 0 0 1-8 0" />
    </GlyphSvg>
  );
}

/** Lucide `chevron-left`. */
export function LucideChevronLeft(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="m15 18-6-6 6-6" />
    </GlyphSvg>
  );
}

/** Lucide `chevron-right`. */
export function LucideChevronRight(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="m9 18 6-6-6-6" />
    </GlyphSvg>
  );
}

/** Lucide `x`. */
export function LucideX(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="M18 6 6 18" />
      <Path d="m6 6 12 12" />
    </GlyphSvg>
  );
}

/** Lucide `search`. */
export function LucideSearch(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="m21 21-4.34-4.34" />
      <Circle cx="11" cy="11" r="8" />
    </GlyphSvg>
  );
}

/** Lucide `plus`. */
export function LucidePlus(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="M5 12h14" />
      <Path d="M12 5v14" />
    </GlyphSvg>
  );
}

/** Lucide `minus`. */
export function LucideMinus(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="M5 12h14" />
    </GlyphSvg>
  );
}

/** Lucide `check`. */
export function LucideCheck(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="M20 6 9 17l-5-5" />
    </GlyphSvg>
  );
}

/** Lucide `info`. */
export function LucideInfo(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Circle cx="12" cy="12" r="10" />
      <Path d="M12 16v-4" />
      <Path d="M12 8h.01" />
    </GlyphSvg>
  );
}

/** Lucide `alert-circle`. */
export function LucideAlertCircle(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Circle cx="12" cy="12" r="10" />
      <Line x1="12" x2="12" y1="8" y2="12" />
      <Line x1="12" x2="12.01" y1="16" y2="16" />
    </GlyphSvg>
  );
}

/** Lucide `map-pin`. */
export function LucideMapPin(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
      <Circle cx="12" cy="10" r="3" />
    </GlyphSvg>
  );
}

/** Lucide `clock`. */
export function LucideClock(props: GlyphProps): JSX.Element {
  return (
    <GlyphSvg {...props}>
      <Circle cx="12" cy="12" r="10" />
      <Polyline points="12 6 12 12 16 14" />
    </GlyphSvg>
  );
}
