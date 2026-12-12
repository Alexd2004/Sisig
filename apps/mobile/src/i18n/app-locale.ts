import { DEFAULT_LOCALE, SUPPORTED_LOCALES, isAppLocale, setAppLocale } from '@sisig/i18n';

/** The parts of an expo-localization Locale used to pick the app language. */
export interface DeviceLocale {
  languageTag: string;
  languageCode: string | null;
}

/**
 * Picks the app locale (PLAT-09). In order: a dev override (EXPO_PUBLIC_LOCALE, which
 * also allows the en-XA pseudo-locale), the first device locale with resource files,
 * then the first device language with any shipped regional variant, then en-CA.
 *
 * Only shipped locales are returned, so a fr-CA device stays fully en-CA (text and
 * number formats) until fr-CA resource files exist.
 */
export function resolveAppLocale(
  deviceLocales: readonly DeviceLocale[] | null | undefined,
  override?: string
): string {
  if (override !== undefined && override !== '' && isAppLocale(override)) {
    return override;
  }
  const supported = SUPPORTED_LOCALES as readonly string[];
  // Guard against a missing or mocked native module returning something other than a list.
  const device = Array.isArray(deviceLocales) ? deviceLocales : [];
  for (const { languageTag } of device) {
    const match = supported.find((locale) => locale.toLowerCase() === languageTag.toLowerCase());
    if (match !== undefined) {
      return match;
    }
  }
  for (const { languageCode } of device) {
    const match =
      languageCode === null
        ? undefined
        : supported.find((locale) => locale.split('-')[0] === languageCode.toLowerCase());
    if (match !== undefined) {
      return match;
    }
  }
  return DEFAULT_LOCALE;
}

/**
 * Sets the app language from the device settings once at startup. The override is read
 * only in development builds, so a release build always follows the device.
 */
export function initAppLocale(): void {
  const override = __DEV__ ? process.env.EXPO_PUBLIC_LOCALE : undefined;
  let deviceLocales: readonly DeviceLocale[] | undefined;
  try {
    // Required lazily: expo-localization looks up its native module when it is imported, so a
    // dev client built before PLAT-09 would crash on a top-level import. Here it falls back to en-CA.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const localization = require('expo-localization') as typeof import('expo-localization');
    deviceLocales = localization.getLocales();
  } catch {
    deviceLocales = undefined;
  }
  void setAppLocale(resolveAppLocale(deviceLocales, override));
}
