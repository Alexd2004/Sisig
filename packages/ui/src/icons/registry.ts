/**
 * The icon name registry (added in THEME-05). Screens refer to icons by these
 * names only, so an icon can be swapped (for example a placeholder for final
 * DSGN-01 art) in one line here.
 *
 * Lucide icons are in lucide.tsx (see its header for why they are not imported
 * from @tamagui/lucide-icons). Licences are in docs/licences.md.
 */
import {
  LucideAlertCircle,
  LucideCheck,
  LucideChevronLeft,
  LucideChevronRight,
  LucideClock,
  LucideGift,
  LucideHome,
  LucideInfo,
  LucideMapPin,
  LucideMenu,
  LucideMinus,
  LucidePlus,
  LucideSearch,
  LucideShoppingBag,
  LucideUtensilsCrossed,
  LucideX,
} from './lucide';
import {
  DeliveryBikeGlyph,
  PointsCoinGlyph,
  QrGlyph,
  ReceiptGlyph,
  RiceBowlGlyph,
  SisigPlateGlyph,
} from './custom';
import type { Glyph } from './glyph';

/** Custom glyphs that are PLACEHOLDER art until DSGN-01 delivers the final icons. */
export const PLACEHOLDER_ICON_NAMES = [
  'sisigPlate',
  'riceBowl',
  'pointsCoin',
  'qr',
  'receipt',
  'deliveryBike',
] as const;

export const ICONS = {
  // Lucide. `home`, `order`, `rewards` and `more` are named for their tab; the
  // rest are named for what they show.
  home: LucideHome,
  order: LucideUtensilsCrossed,
  rewards: LucideGift,
  more: LucideMenu,
  bag: LucideShoppingBag,
  chevronLeft: LucideChevronLeft,
  chevronRight: LucideChevronRight,
  close: LucideX,
  search: LucideSearch,
  plus: LucidePlus,
  minus: LucideMinus,
  check: LucideCheck,
  info: LucideInfo,
  alert: LucideAlertCircle,
  location: LucideMapPin,
  time: LucideClock,
  // Custom (PLACEHOLDER, DSGN-01)
  sisigPlate: SisigPlateGlyph,
  riceBowl: RiceBowlGlyph,
  pointsCoin: PointsCoinGlyph,
  qr: QrGlyph,
  receipt: ReceiptGlyph,
  deliveryBike: DeliveryBikeGlyph,
} satisfies Record<string, Glyph>;

export type IconName = keyof typeof ICONS;
