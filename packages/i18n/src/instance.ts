import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DEFAULT_LOCALE, PSEUDO_LOCALE } from './config';
import { NAMESPACES, SUPPORTED_LOCALES, resources } from './locales';
import { pseudoLocalizeResources } from './pseudo';

/**
 * The app's single i18next instance. Only this package imports i18next, so pnpm
 * or Metro can never end up with two copies holding different languages.
 *
 * Resources are bundled, so init is synchronous (`initAsync: false`): `t()` works
 * as soon as this module is imported, including in Jest, with no provider.
 *
 * Change the language with setAppLocale(), not i18n.changeLanguage(): only setAppLocale
 * builds the en-XA pseudo-locale bundles and falls back to en-CA for unknown locales.
 */
export const i18n = i18next.createInstance();

void i18n.use(initReactI18next).init({
  resources,
  lng: DEFAULT_LOCALE,
  fallbackLng: DEFAULT_LOCALE,
  supportedLngs: [...SUPPORTED_LOCALES, PSEUDO_LOCALE],
  // Use the exact tag only; never try to load a bare 'en' or 'fr' bundle.
  load: 'currentOnly',
  ns: [...NAMESPACES],
  defaultNS: 'shell',
  initAsync: false,
  // React escapes text already.
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
  // Keep the console clean (the repo lints no-console and Jest output is checked).
  showSupportNotice: false,
});

/** Whether `locale` can be passed to setAppLocale. */
export function isAppLocale(locale: string): boolean {
  return locale === PSEUDO_LOCALE || (SUPPORTED_LOCALES as string[]).includes(locale);
}

/**
 * Switches the app language. Unknown locales fall back to DEFAULT_LOCALE. The
 * pseudo-locale's bundles are generated from en-CA the first time it is used.
 * Resources are bundled, so the switch has happened by the time this returns.
 */
export function setAppLocale(locale: string): Promise<unknown> {
  const target = isAppLocale(locale) ? locale : DEFAULT_LOCALE;
  if (target === PSEUDO_LOCALE && !i18n.hasResourceBundle(PSEUDO_LOCALE, NAMESPACES[0])) {
    const base = resources[DEFAULT_LOCALE];
    for (const ns of NAMESPACES) {
      i18n.addResourceBundle(PSEUDO_LOCALE, ns, pseudoLocalizeResources(base[ns]));
    }
  }
  return i18n.changeLanguage(target);
}

/** The active app locale, for example 'en-CA'. */
export function getAppLocale(): string {
  return i18n.resolvedLanguage ?? i18n.language ?? DEFAULT_LOCALE;
}
