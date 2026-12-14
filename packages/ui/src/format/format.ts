/**
 * @deprecated Since PLAT-09 the formatters live in @sisig/i18n (one module for prices,
 * points, dates and pickup times). This file only re-exports them so existing imports keep
 * working; new code should import from '@sisig/i18n' or use its useFormat() hook, which
 * re-renders when the language changes.
 */
export { formatPoints, formatPointsSpoken, formatPointsValue, formatPrice } from '@sisig/i18n';
