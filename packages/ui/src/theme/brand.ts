/**
 * Brand token file: the single source of truth for brand colours and fonts.
 *
 * Brand colours (DSGN-07): red, black and white were sampled from the client's
 * final Sisig Eh! logo artwork (see docs/BRAND-ASSETS.md). The fonts are still
 * placeholders until the client's licensed brand fonts arrive. To rebrand,
 * change values in this file only. Components must reference semantic names
 * (background, primary, ...), never raw hex values.
 *
 * Every semantic token must exist in both themes; the contrast test in
 * contrast.test.ts enforces WCAG AA for the foreground/background pairs.
 */

export const SEMANTIC_TOKENS = [
  'background',
  'surface',
  'surfaceMuted',
  'foreground',
  'foregroundMuted',
  'placeholder',
  'border',
  'primary',
  'primaryPressed',
  'primaryForeground',
  'accent',
  'accentForeground',
  'success',
  'successForeground',
  'warning',
  'warningForeground',
  'danger',
  'dangerForeground',
  'bubble',
  'bubbleForeground',
  // Added in THEME-04: translucent backdrop behind Sheet and Dialog. Decorative,
  // never under text, so it has no contrast pair.
  'scrim',
] as const;

export type SemanticToken = (typeof SEMANTIC_TOKENS)[number];
export type SemanticTheme = Record<SemanticToken, string>;

/** Raw colour values. Only the semantic themes below reference these. */
export const palette = {
  white: '#FFFFFF',
  black: '#000000',

  /**
   * Pure logo red, sampled from the artwork. Decoration and native config only
   * (notification tint, artwork backgrounds). It is about 4.1:1 on white, below
   * WCAG AA for text, so never use it for text or button fills: use `primary`.
   */
  brandRed: '#FC0000',
  /**
   * Accessible brand reds (a separate scale from the red700/red400 used by danger):
   * light theme text, buttons and links.
   */
  brandRed600: '#D10000',
  brandRed800: '#A30000',
  /** Accessible brand reds for the dark theme. */
  brandRed300: '#FF6B6B',
  brandRed200: '#FF9999',

  gray050: '#F9F9F9',
  gray100: '#F5F5F5',
  gray200: '#E0E0E0',
  gray300: '#E5E5EA',
  gray500: '#6B6B6B',
  gray600: '#666666',
  gray800: '#333333',

  ink950: '#111111',
  ink900: '#1C1C1E',
  ink850: '#2A2A2D',
  ink700: '#3A3A3C',
  ink400: '#9A9AA0',
  ink300: '#A3A3A3',
  paper100: '#F2F2F2',

  green700: '#15803D',
  green400: '#4ADE80',

  amber700: '#B45309',
  amber400: '#FBBF24',

  red700: '#B91C1C',
  red400: '#F87171',

  // Translucent black (8-digit hex: RRGGBBAA) for overlay backdrops.
  scrimLight: '#0A0A0A66',
  scrimDark: '#000000A3',
} as const;

/**
 * The three logo colours as sampled from the artwork, for places that cannot use
 * a theme: native app config (app.json icon background, splash background,
 * notification tint) and artwork. apps/mobile/src/app-config.test.ts checks that
 * app.json uses these values. Not for text: see `palette.brandRed`.
 */
export const brandColors = {
  red: palette.brandRed,
  black: palette.black,
  white: palette.white,
} as const;

/**
 * Semantic themes. `primary` (accessible brand red) is for buttons, links and
 * focus; `accent` (brand black in light, white in dark) is for highlights such as
 * badges and points, mirroring the logo's black tagline banner. `danger` keeps its
 * placeholder reds (red700/red400), which sit close to `primary` (especially in dark
 * mode, #FF6B6B vs #F87171): destructive actions must be told apart by label and
 * confirmation, not colour alone. Separating them is a DSGN-02/DSGN-03 decision.
 */
export const lightTheme: SemanticTheme = {
  background: palette.gray100,
  surface: palette.white,
  surfaceMuted: palette.gray050,
  foreground: palette.gray800,
  foregroundMuted: palette.gray600,
  placeholder: palette.gray500,
  border: palette.gray200,
  primary: palette.brandRed600,
  primaryPressed: palette.brandRed800,
  primaryForeground: palette.white,
  accent: palette.black,
  accentForeground: palette.white,
  success: palette.green700,
  successForeground: palette.white,
  warning: palette.amber700,
  warningForeground: palette.white,
  danger: palette.red700,
  dangerForeground: palette.white,
  bubble: palette.gray300,
  bubbleForeground: palette.gray800,
  scrim: palette.scrimLight,
};

export const darkTheme: SemanticTheme = {
  background: palette.ink950,
  surface: palette.ink900,
  surfaceMuted: palette.ink850,
  foreground: palette.paper100,
  foregroundMuted: palette.ink300,
  placeholder: palette.ink400,
  border: palette.ink700,
  primary: palette.brandRed300,
  primaryPressed: palette.brandRed200,
  primaryForeground: palette.black,
  accent: palette.white,
  accentForeground: palette.black,
  success: palette.green400,
  successForeground: palette.black,
  warning: palette.amber400,
  warningForeground: palette.black,
  danger: palette.red400,
  dangerForeground: palette.black,
  bubble: palette.ink850,
  bubbleForeground: palette.paper100,
  scrim: palette.scrimDark,
};

/**
 * PLACEHOLDER: Inter from Google Fonts (via @expo-google-fonts/inter), used until
 * the client's licensed brand fonts arrive. Family names must match the names
 * registered with expo-font in apps/mobile.
 */
export const brandFonts = {
  body: 'Inter_400Regular',
  heading: 'Inter_600SemiBold',
} as const;

/**
 * Maximum OS font scale (Dynamic Type / font size setting) honoured by Text and
 * TextInput. Above this the text stops growing so key layouts keep their shape.
 */
export const FONT_SCALE_CAP = 1.5;

/**
 * Font scale cap for long-form reading content (CMS pages, FAQ answers, legal documents),
 * opted into with `<Text fontScale="reading">`. Scrolling prose has no fixed layout to
 * protect, so it follows the OS setting up to 200%. Added in MORE-06.
 */
export const READING_FONT_SCALE_CAP = 2;
