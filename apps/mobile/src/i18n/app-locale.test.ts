import { DEFAULT_LOCALE, PSEUDO_LOCALE } from '@sisig/i18n';
import { resolveAppLocale, type DeviceLocale } from './app-locale';

const device = (languageTag: string, languageCode: string | null = null): DeviceLocale => ({
  languageTag,
  languageCode: languageCode ?? languageTag.split('-')[0],
});

describe('resolveAppLocale', () => {
  it('uses an exact device match', () => {
    expect(resolveAppLocale([device('en-CA')])).toBe('en-CA');
  });

  it('matches a shipped regional variant by language', () => {
    expect(resolveAppLocale([device('en-US')])).toBe('en-CA');
  });

  it('keeps a French device on en-CA until fr-CA resources ship', () => {
    expect(resolveAppLocale([device('fr-CA')])).toBe(DEFAULT_LOCALE);
  });

  it('prefers an exact match over an earlier language-only match', () => {
    expect(resolveAppLocale([device('en-GB'), device('en-CA')])).toBe('en-CA');
  });

  it.each([undefined, null, []])('falls back to en-CA for %p', (locales) => {
    expect(resolveAppLocale(locales)).toBe(DEFAULT_LOCALE);
  });

  it('honours a supported override, including the pseudo-locale', () => {
    expect(resolveAppLocale([device('en-CA')], PSEUDO_LOCALE)).toBe(PSEUDO_LOCALE);
  });

  it('ignores an unsupported or empty override', () => {
    expect(resolveAppLocale([device('en-CA')], 'de-DE')).toBe('en-CA');
    expect(resolveAppLocale([device('en-CA')], '')).toBe('en-CA');
  });
});
