/** Locale, currency and time zone defaults for the app (PLAT-09). */

/** The app's base language. Every other locale falls back to it. */
export const DEFAULT_LOCALE = 'en-CA';

/** Every price in the app is Canadian dollars. */
export const DEFAULT_CURRENCY = 'CAD';

/**
 * Store time zone used when a caller does not pass one. Matches the seeded
 * locations.timezone; pass the location's own zone once a screen has it.
 */
export const DEFAULT_TIME_ZONE = 'America/Edmonton';

/**
 * Pseudo-locale for truncation testing. Its strings are generated from the
 * DEFAULT_LOCALE resources at runtime; it is never shipped as a resource file.
 */
export const PSEUDO_LOCALE = 'en-XA';

/**
 * The locale to hand to Intl. The pseudo-locale formats numbers and dates like
 * en-CA; without the mapping Intl would fall back to plain `en` and print 'CA$'.
 */
export function intlLocaleFor(locale: string): string {
  return locale === PSEUDO_LOCALE ? DEFAULT_LOCALE : locale;
}

/**
 * Hour cycle for pickup times. Set explicitly because Hermes (RN 0.74) defaults
 * to a 12-hour clock for every locale, including fr-CA, which uses 24-hour time.
 */
export function hourCycleFor(locale: string): 'h12' | 'h23' {
  return intlLocaleFor(locale).toLowerCase().startsWith('fr') ? 'h23' : 'h12';
}
