import React, { useEffect, useMemo, useState } from 'react';
import { AppState, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Icon } from '../icons/Icon';
import { decorativeA11yProps, graphicA11yProps } from '../imageA11y';
import { Text } from '../Text';
import { useAppColors } from '../theme/hooks';
import { useImageConfig } from './ImageConfigProvider';
import { storageImageUrl, toPixels } from './imageUrl';

/**
 * Display sizes in pt. `thumbnail` is a fixed square for list rows. `card` fills
 * its container's width at 16:9; its request width is the widest phone layout.
 */
export const IMAGE_PRESETS = {
  thumbnail: { width: 72, height: 72 },
  card: { width: 400, height: 225 },
} as const;

export type ImagePreset = keyof typeof IMAGE_PRESETS;

// TODO(PLAT-09): move to the i18n resources once they exist.
export const IMAGE_FALLBACK_TEXT = 'Photo coming soon';

/** Crossfade from placeholder to image, in ms. Opacity only, so it is reduced-motion safe. */
const TRANSITION_MS = 150;

/** An image either says what it shows or is explicitly marked decorative. */
type AppImageA11y =
  | { accessibilityLabel: string; decorative?: false }
  | { decorative: true; accessibilityLabel?: never };

export type AppImageProps = AppImageA11y & {
  /** The image URI. Null, undefined or blank shows the branded fallback. */
  uri: string | null | undefined;
  preset: ImagePreset;
  /** Shown while the image loads (for example stored next to the menu item). */
  blurhash?: string | null;
  /** Defaults to `cover`. */
  contentFit?: 'cover' | 'contain';
  borderRadius?: number;
  /**
   * Margins, alignment and similar. Do not change the box size here: the request
   * size comes from the preset, so a bigger box would show an upscaled image.
   */
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Image wrapper on expo-image (added in THEME-05).
 *
 * - While loading: the blurhash if given, over a muted surface.
 * - Missing URI or a failed load: a branded "Photo coming soon" fallback, so a
 *   broken-image state is never shown. A failed load is retried when the URI
 *   changes or the app returns to the foreground (for example after being offline).
 * - Cached in memory and on disk; requested at the preset's pixel size when
 *   Supabase Storage transformations are on (see ImageConfigProvider).
 */
export function AppImage(props: AppImageProps): JSX.Element {
  const { uri, preset, blurhash, contentFit = 'cover', borderRadius = 0, style, testID } = props;
  const colors = useAppColors();
  const { storageTransforms } = useImageConfig();
  // Keyed on the URI, so a recycled list row or a new URI clears the error.
  const [failedUri, setFailedUri] = useState<string | null>(null);

  const source = uri?.trim() ? uri.trim() : null;
  const failed = source !== null && failedUri === source;
  const showFallback = source === null || failed;
  const size = IMAGE_PRESETS[preset];
  // A blank label would make a focusable image with no name, so it counts as decorative.
  const a11y = props.decorative ? decorativeA11yProps : graphicA11yProps(props.accessibilityLabel);

  // Only rows that failed listen, and only until they retry.
  useEffect(() => {
    if (!failed) {
      return undefined;
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setFailedUri(null);
      }
    });
    return () => subscription.remove();
  }, [failed]);

  // Stable source identity, so recycled list rows do not reapply an unchanged source.
  const imageSource = useMemo(
    () =>
      source === null
        ? null
        : {
            uri: storageImageUrl(
              source,
              { width: toPixels(size.width), height: toPixels(size.height) },
              { enabled: storageTransforms, resize: contentFit }
            ),
          },
    [source, size, storageTransforms, contentFit]
  );

  return (
    <View
      testID={testID}
      {...a11y}
      style={[
        styles.container,
        preset === 'thumbnail'
          ? { width: size.width, height: size.height }
          : { width: '100%', aspectRatio: size.width / size.height },
        { borderRadius, backgroundColor: colors.surfaceMuted },
        style,
      ]}
    >
      {showFallback ? (
        <View style={styles.fallback} {...decorativeA11yProps}>
          <Icon
            name="sisigPlate"
            size={preset === 'thumbnail' ? 'lg' : 'xl'}
            color="foregroundMuted"
          />
          {preset === 'thumbnail' ? null : (
            <Text variant="caption" tone="muted">
              {IMAGE_FALLBACK_TEXT}
            </Text>
          )}
        </View>
      ) : (
        <Image
          source={imageSource}
          placeholder={blurhash ? { blurhash } : undefined}
          placeholderContentFit="cover"
          contentFit={contentFit}
          cachePolicy="memory-disk"
          recyclingKey={source}
          transition={TRANSITION_MS}
          onError={() => setFailedUri(source)}
          accessible={false}
          style={StyleSheet.absoluteFill}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 8,
  },
});
