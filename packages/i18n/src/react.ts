import { useMemo } from 'react';
import { useTranslation as useI18nextTranslation } from 'react-i18next';
import {
  formatDate,
  formatPickupTime,
  formatPoints,
  formatPointsSpoken,
  formatPointsValue,
  formatPrice,
  type DateInput,
  type DateOptions,
  type DateStyle,
  type PriceOptions,
} from './format';
import { getAppLocale, i18n } from './instance';
import type { Namespace } from './locales';

/**
 * `useTranslation` bound to the app's i18next instance. Re-renders the component
 * when the language changes. Defaults to the `shell` namespace.
 */
export function useTranslation(ns?: Namespace) {
  return useI18nextTranslation(ns, { i18n });
}

export interface Formatters {
  locale: string;
  formatPrice: (cents: number, options?: Omit<PriceOptions, 'locale'>) => string;
  formatPoints: (points: number) => string;
  formatPointsSpoken: (points: number) => string;
  formatPointsValue: (points: number) => string;
  formatDate: (
    date: DateInput,
    options?: Omit<DateOptions, 'locale'> & { style?: DateStyle }
  ) => string;
  formatPickupTime: (date: DateInput, options?: Omit<DateOptions, 'locale'>) => string;
}

/** The formatters bound to the active app locale; the component re-renders when it changes. */
export function useFormat(): Formatters {
  const { i18n: instance } = useTranslation('ui');
  const locale = instance.resolvedLanguage ?? getAppLocale();
  return useMemo(
    () => ({
      locale,
      formatPrice: (cents, options) => formatPrice(cents, { ...options, locale }),
      formatPoints: (points) => formatPoints(points, { locale }),
      formatPointsSpoken: (points) => formatPointsSpoken(points, { locale }),
      formatPointsValue: (points) => formatPointsValue(points, { locale }),
      formatDate: (date, options) => formatDate(date, { ...options, locale }),
      formatPickupTime: (date, options) => formatPickupTime(date, { ...options, locale }),
    }),
    [locale]
  );
}
