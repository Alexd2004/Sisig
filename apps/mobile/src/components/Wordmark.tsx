import { useTranslation } from '@sisig/i18n';
import { Image, StyleSheet, useColorScheme } from 'react-native';
// Client logo wordmark (DSGN-07). The light-background file has a black tagline and the
// dark-background file a white one. See docs/BRAND-ASSETS.md.
import WORDMARK_ON_DARK from '../../assets/brand/wordmark-dark.png';
import WORDMARK_ON_LIGHT from '../../assets/brand/wordmark-light.png';

/** Pixel size of both wordmark files. Wordmark.test.tsx checks it against the PNGs. */
export const WORDMARK_SIZE = { width: 960, height: 321 } as const;

interface WordmarkProps {
  /** Rendered width in points. Height follows the artwork's aspect ratio. */
  width?: number;
  /**
   * Hide the image from screen readers when visible text next to it already says
   * the brand name (for example a "Welcome to Sisig Eh!" title).
   */
  decorative?: boolean;
}

/** The Sisig Eh! wordmark, picking the variant that reads on the current OS theme. */
export function Wordmark({ width = 240, decorative = false }: WordmarkProps): JSX.Element {
  // Same source as AppThemeProvider: the theme follows the OS (no in-app override in v1).
  const scheme = useColorScheme();
  const { t } = useTranslation();

  return (
    <Image
      testID="wordmark"
      source={scheme === 'dark' ? WORDMARK_ON_DARK : WORDMARK_ON_LIGHT}
      style={[styles.image, { width }]}
      resizeMode="contain"
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : 'image'}
      accessibilityLabel={decorative ? undefined : t('brand.wordmarkA11y')}
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
      accessibilityElementsHidden={decorative}
    />
  );
}

const styles = StyleSheet.create({
  image: {
    aspectRatio: WORDMARK_SIZE.width / WORDMARK_SIZE.height,
    height: undefined,
  },
});
