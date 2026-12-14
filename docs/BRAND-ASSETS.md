# Brand Assets

Added in DSGN-07 (with the brand-asset part of DSGN-01). This page covers where the Sisig Eh! logo files come from, which derivative is used where, and the brand colour tokens sampled from the artwork.

## Source files (not in the repo)

The client supplied the final logo artwork in November 2026 as a zip named `fwdsisigehlogo`:

| Source file | What it is |
|---|---|
| `SISIG EH! LOGO. FINAL ARTWORK.ai` / `.png` (15000x15000, transparent) | Full mascot logo: chef with thumbs-up, flames, "SISIG EH!" wordmark, "Filipino's Famous Favorite" tagline, sisig board, "In God We Trust" |
| `SISIG EH! LOGO NAME. BLACK TAGLINE.png` / `.psd` / `.jpg` (3300x2550, transparent) | Wordmark and tagline for light backgrounds |
| `SISIG EH! LOGO NAME. WHITE TAGLINE.png` / `.psd` / `.jpg` (3300x2550, transparent) | Wordmark and tagline for dark backgrounds |

The `.ai`, `.psd`, `.jpg` and full-size PNG files stay **outside the repo** (they total about 17 MB). Keep the original zip in the project's shared drive; it is the master for any new export. Only right-sized derivatives are committed.

## Committed derivatives

All files are in `apps/mobile/assets/`. `app.json` sets `assetBundlePatterns: ["**/*"]`, which can embed every file in that folder in builds that use expo-updates, so keep them small and do not put docs there. Today the JS bundle only includes the images code imports (the two wordmarks).

| File | Size | Made from | Used by |
|---|---|---|---|
| `brand/logo.png` | 1001x1024, transparent | Full artwork, trimmed and resized | Not used by code yet: the full logo for future screens (for example the THEME-03 loading screen) |
| `brand/wordmark-light.png` | 960x321, transparent | Black-tagline wordmark, trimmed | Light backgrounds. `Wordmark` component (`apps/mobile/src/components/Wordmark.tsx`) |
| `brand/wordmark-dark.png` | 960x321, transparent | White-tagline wordmark, trimmed | Dark backgrounds. `Wordmark` component |
| `icon.png` | 1024x1024, RGB, no transparency | Mascot crop (head, cap, thumbs-up) on white | `expo.icon` (iOS and fallback) |
| `adaptive-icon.png` | 1024x1024, transparent | Same mascot framing, placed for the Android safe zone | `android.adaptiveIcon.foregroundImage` (background colour `#FFFFFF`) |
| `adaptive-icon-monochrome.png` | 1024x1024, white on transparent | Silhouette of the mascot bust with the line art cut out | `android.adaptiveIcon.monochromeImage` (Android 13+ themed icons) |
| `notification-icon.png` | 96x96, white on transparent | Filled silhouette of the mascot bust | `notification.icon` (Android status bar), tinted `#FC0000` |
| `favicon.png` | 48x48 | `icon.png` resized | `web.favicon` |
| `splash.png` | 1284x1284, transparent | Full artwork centred at about 62% of the width | Native splash, light (`#FFFFFF`) and dark (`#000000`) |

### Why the icon is a crop of the mascot

The full logo and the wordmark were previewed at 180, 96 and 48 px. At 48 px (the size of an Android launcher icon and close to the 29 pt iOS settings icon) the "SISIG EH!" lettering is a red smudge and the tagline and "In God We Trust" disappear. The mascot's face, red cap and thumbs-up stay recognisable down to 48 px, so the icon is that crop on white. The lettering stays in the splash screen and in the app, where it is large enough to read.

The Android foreground uses the same framing as the iOS icon: the head sits inside the 66 dp safe circle and the top of the lettering falls below the 72 dp visible area, so circle and squircle masks show the same picture without clipping the face or showing half a letter.

### How the files were made

Crop, resize and background only; nothing in the logo was redrawn or recoloured. The one exception is the two platform-mandated single-colour icons (monochrome themed icon and notification icon): Android only uses their alpha channel, so they are silhouettes derived from the artwork's black outlines. They need the owner's sign-off like the colour icon.

Steps, for re-exporting when the artwork changes (Pillow on macOS):

1. Downscale the 15000 px PNG to 3000 px with `sips -Z 3000` (Pillow refuses images over about 179 megapixels).
2. Measure positions in artwork units, where 1 unit is 1/1000 of the artwork's width. The mascot head, cap and thumb are centred on (448, 200).
3. Adaptive foreground: scale the artwork to 1.6 px per unit and crop a 1024 px square centred on (448, 200). iOS icon: the same crop at 2.4 px per unit (the 72/108 visible window of the adaptive icon), composited on white and saved without alpha. Favicon: the iOS icon at 48 px.
4. Monochrome: in the adaptive foreground, mark pixels darker than luminance 70 as outline, flood-fill the background from the top corners and sides, and treat everything not reached as the bust. Cut the outline back out of the bust and save it as white on transparent.
5. Notification: the same filled silhouette from a tighter crop (2.48 px per unit, centred on (455, 214)), resized to 88 px on a 96 px transparent canvas.
6. Splash and `brand/logo.png`: the full artwork trimmed to its edges and resized. Wordmarks: each wordmark PNG trimmed and resized to 960 px wide.
7. Save PNGs with `optimize=True`. The flat-colour art (adaptive foreground, splash, logo) is quantized to a 256-colour palette, which cuts it to about 100 KB with no visible change. `icon.png` stays full RGB.

## Brand colours

Sampled from the artwork's pixels. Red, black and white are the three primary brand colours (the artwork also has flame orange and yellow, skin, wood and vegetable tones, which are illustration colours, not tokens).

| Colour | Hex | Token |
|---|---|---|
| Logo red | `#FC0000` | `palette.brandRed`, `brandColors.red` |
| Logo black | `#000000` | `palette.black`, `brandColors.black` |
| Logo white | `#FFFFFF` | `palette.white`, `brandColors.white` |

Logo red is about 4.1:1 on white and 3.75:1 on the light background, below WCAG AA (4.5:1) for text. So the themes use darker and lighter reds for anything that carries text:

| Token | Light | Dark | Use for |
|---|---|---|---|
| `brandRed` (palette) | `#FC0000` | `#FC0000` | Decoration and native config only: notification tint, artwork. Never text or a button fill. |
| `primary` | `brandRed600` `#D10000` | `brandRed300` `#FF6B6B` | Buttons, links, focus borders, primary text accents |
| `primaryPressed` | `brandRed800` `#A30000` | `brandRed200` `#FF9999` | Pressed state of primary buttons |
| `primaryForeground` | white | black | Text on `primary` |
| `accent` | black | white | Highlights such as badges and points |
| `accentForeground` | white | black | Text on `accent` |
| `danger` | `red700` `#B91C1C` (unchanged) | `red400` `#F87171` (unchanged) | Errors and destructive actions |

`brandColors` (exported from `@sisig/ui`) holds the three logo colours for places that cannot use a theme. `apps/mobile/src/app-config.test.ts` fails if `app.json` stops using them for the adaptive icon background, splash backgrounds and notification tint. The contrast test (`packages/ui/src/theme/contrast.test.ts`) checks every themed pair.

Known overlap: `primary` and `danger` are both red. In light mode `#D10000` vs `#B91C1C` is close; in dark mode `#FF6B6B` vs `#F87171` is nearly identical, so a primary and a destructive button look alike. Destructive actions must be told apart by their label and a confirmation step, not colour. The design system work (DSGN-02/DSGN-03) should decide whether `danger` moves away from the brand red.

`accent` is black in light mode (white in dark), mirroring the black banner behind the logo's tagline. It is close to body text colour, so it reads as emphasis rather than a second hue. Red is taken by `primary`, and the flame orange and yellow fail AA as text on white or collide with `warning`. DSGN-02/DSGN-03 can revisit this.

## Native splash

The splash is the full logo on white in light mode and on black in dark mode (`ios.splash.dark`, `android.splash.dark`). The artwork has a white keyline around its edge, so it reads on black without a separate dark version. The loading screen (THEME-03) should start on the same colours so the hand-off has no flash.

## Open items for the owner (LEGAL-12)

- **Final icon sign-off:** the owner approves the mascot-crop icon, the monochrome icon and the notification silhouette in writing (DSGN-07).
- **Logo lettering font:** confirm the licence of the typeface used in the "SISIG EH!" wordmark and tagline. The logo PNGs are fine to ship as images, but the font must not be used to set new text unless its licence allows app and web embedding.
- **Usage rights:** confirm in writing that Sisig Eh! owns the logo artwork (or holds a licence from the designer) that covers use in the mobile app, the admin app, store listings and marketing.

## Not done yet

- Dev and staging icons and names: DEVOPS-01 adds the app variants (`app.config`), then badged icons can be added here.
- iOS 18 dark and tinted icons: need the `ios.icon` object from Expo SDK 52. SDK 51 accepts a single icon file.
- On Android 12+ the system splash API can show the launcher icon on the background colour before the image splash appears. Check on a device; the SDK 52 `expo-splash-screen` config plugin is the full fix.
