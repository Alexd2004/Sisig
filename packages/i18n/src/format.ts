/**
 * The app's one formatting module (PLAT-09): prices, points, dates and pickup times.
 * Moved here from packages/ui/src/format (THEME-02) with the same signatures:
 * integer cents, integer points, RangeError on anything else.
 *
 * Every function formats for the active app locale unless `locale` is passed, and
 * every date or time is shown in the store's time zone (DEFAULT_TIME_ZONE unless
 * `timeZone` is passed), never the device's. React components should use
 * `useFormat()` so they re-render when the language changes.
 *
 * Hermes (RN 0.74) has no Intl.PluralRules, no NumberFormat.formatToParts and no
 * RelativeTimeFormat, so nothing here uses them. See the package README.
 * scripts/hermes-intl-probe.js repeats the Intl options used below: update it with them.
 */
import { DEFAULT_CURRENCY, DEFAULT_TIME_ZONE, hourCycleFor, intlLocaleFor } from './config';
import { getAppLocale, i18n } from './instance';

export interface LocaleOptions {
  /** BCP 47 tag such as 'en-CA' or 'fr-CA'. Defaults to the active app locale. */
  locale?: string;
}

export interface PriceOptions extends LocaleOptions {
  /** ISO 4217 code. Defaults to CAD. */
  currency?: string;
}

export interface DateOptions extends LocaleOptions {
  /** IANA zone, for example a location's `timezone`. Defaults to America/Edmonton. */
  timeZone?: string;
}

/** 'short': 'Jan 15'. 'medium' (default): 'Thu, Jan 15'. 'long': 'Thursday, January 15, 2026'. */
export type DateStyle = 'short' | 'medium' | 'long';

export type DateInput = Date | string | number;

const DATE_STYLES: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { month: 'short', day: 'numeric' },
  medium: { weekday: 'short', month: 'short', day: 'numeric' },
  long: { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' },
};

const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();

function cached<T>(cache: Map<string, T>, key: string, create: () => T): T {
  let value = cache.get(key);
  if (value === undefined) {
    value = create();
    cache.set(key, value);
  }
  return value;
}

function assertInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer, received ${value}`);
  }
}

function toDate(input: DateInput): Date {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid date: ${String(input)}`);
  }
  return date;
}

function resolveLocale(options?: LocaleOptions): string {
  return options?.locale ?? getAppLocale();
}

/** Grouped number without the unit, for example 1250 -> '1,250' (fr-CA: '1 250'). */
export function formatPointsValue(points: number, options?: LocaleOptions): string {
  assertInteger(points, 'points');
  const locale = intlLocaleFor(resolveLocale(options));
  return cached(
    numberFormats,
    `points|${locale}`,
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
  ).format(points);
}

function pointsText(key: 'short' | 'spoken', points: number, options?: LocaleOptions): string {
  const lng = resolveLocale(options);
  const value = formatPointsValue(points, { locale: lng });
  // Plural by magnitude so -1 reads '1 pt' like +1. Hermes has no Intl.PluralRules,
  // and i18next's fallback rule only knows 1 = 'one', which matches English.
  return i18n.t(`points.${key}`, { ns: 'ui', lng, count: Math.abs(points), value });
}

/** Points balance, for example 1250 -> '1,250 pts' and 1 -> '1 pt'. */
export function formatPoints(points: number, options?: LocaleOptions): string {
  return pointsText('short', points, options);
}

/** Spoken form of a points balance, for example 1250 -> '1,250 points'. */
export function formatPointsSpoken(points: number, options?: LocaleOptions): string {
  return pointsText('spoken', points, options);
}

/**
 * Price from integer cents, for example 1499 -> '$14.99' (en-CA) or '14,99 $' (fr-CA,
 * with a no-break space before the symbol). CAD always shows a bare '$', never 'CA$'.
 */
export function formatPrice(cents: number, options?: PriceOptions): string {
  assertInteger(cents, 'cents');
  const locale = intlLocaleFor(resolveLocale(options));
  const currency = options?.currency ?? DEFAULT_CURRENCY;
  return cached(
    numberFormats,
    `price|${locale}|${currency}`,
    () =>
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
  ).format(cents / 100);
}

/** Calendar date in the store's time zone, for example 'Thu, Jan 15' (fr-CA: 'jeu. 15 janv.'). */
export function formatDate(date: DateInput, options?: DateOptions & { style?: DateStyle }): string {
  const locale = intlLocaleFor(resolveLocale(options));
  const timeZone = options?.timeZone ?? DEFAULT_TIME_ZONE;
  const style = options?.style ?? 'medium';
  return cached(
    dateFormats,
    `date|${locale}|${timeZone}|${style}`,
    () => new Intl.DateTimeFormat(locale, { ...DATE_STYLES[style], timeZone })
  ).format(toDate(date));
}

/**
 * Pickup time in the store's time zone, for example '11:30 a.m.' (en-CA) or '11 h 30'
 * (fr-CA). The exact punctuation differs between ICU builds (Node vs Hermes); see README.
 */
export function formatPickupTime(date: DateInput, options?: DateOptions): string {
  const locale = intlLocaleFor(resolveLocale(options));
  const timeZone = options?.timeZone ?? DEFAULT_TIME_ZONE;
  const hourCycle = hourCycleFor(locale);
  return cached(
    dateFormats,
    `time|${locale}|${timeZone}|${hourCycle}`,
    () =>
      new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', hourCycle, timeZone })
  ).format(toDate(date));
}
