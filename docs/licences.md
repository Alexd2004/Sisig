# Icon, Illustration and Image Licences

Added in THEME-05. This file records the source and licence of every icon set, icon and illustration the apps ship. Add a row here, in the same PR, before using any new icon, illustration or image source. Fonts are tracked separately under "Pending client assets" in the [root README](../README.md#pending-client-assets).

## Icon sets

| Asset | Where it comes from | Licence | Used in | Notes |
|---|---|---|---|---|
| Lucide icons | [lucide.dev](https://lucide.dev). The SVG shapes were copied from `@tamagui/lucide-icons` 1.144.4 into `packages/ui/src/icons/lucide.tsx`; the package is not a dependency. | ISC (Lucide Icons and Contributors). Icons derived from Feather are also under MIT (Cole Bemis). | `packages/ui/src/icons/lucide.tsx`, registered in `registry.ts` as `home`, `order`, `rewards`, `more`, `bag`, `chevronLeft`, `chevronRight`, `close`, `search`, `plus`, `minus`, `check`, `info`, `alert`, `location`, `time` | Both licences allow copying and modification in a commercial app, provided the copyright and permission notice travel with copies. Both notices are reproduced in the `lucide.tsx` header; a source-file header does not ship in the compiled app, so before the first store release the app needs an open-source notices screen that includes Lucide (pre-release follow-up, flagged in the THEME-05 PR). |
| Material Community Icons | [Pictogrammers](https://pictogrammers.com/library/mdi/), through `@expo/vector-icons` (MIT) | Apache-2.0 (icons) | `apps/mobile/app/(tabs)/more/index.tsx` (menu row icons) | In use before THEME-05. The tab bar moved to the `@sisig/ui` icon set in THEME-05. |

## Custom icons and illustrations

All of these are PLACEHOLDER art. The final brand icons and illustrations are part of the open DSGN-01 owner decision. They are original drawings made from basic shapes for this project; no third-party or competitor artwork was copied or traced. The project owns them.

| Asset | Where it lives | Licence | Notes |
|---|---|---|---|
| Custom icons: `sisigPlate`, `riceBowl`, `pointsCoin`, `qr`, `receipt`, `deliveryBike` | `packages/ui/src/icons/custom.tsx` | Original project work | Drawn on Lucide's 24x24 grid with round caps. Listed in `PLACEHOLDER_ICON_NAMES`. |
| Empty-state illustrations: `emptyBag`, `noOrders`, `noRewards`, `noResults` | `packages/ui/src/illustrations/Illustration.tsx` | Original project work | Simple brand shapes coloured from the theme tokens. |
| Image fallback ("Photo coming soon") | `packages/ui/src/images/AppImage.tsx` | Original project work | Uses the `sisigPlate` placeholder icon. |

When DSGN-01 delivers final art, record its source and licence (for example "commissioned, rights assigned to the client" or a stock licence and its terms) here and remove the PLACEHOLDER notes.

## Libraries that draw images

These are code licences, listed because they ship in the app with the assets above.

| Package | Licence |
|---|---|
| `react-native-svg` 15.2.0 | MIT |
| `expo-image` ~1.13.0 | MIT |

## Menu photos

No menu photos ship in the app. Photos will be uploaded to Supabase Storage (DATA-11). Whoever uploads them must hold the rights; record the photo source (client-supplied or commissioned) here when the first photos are added.
