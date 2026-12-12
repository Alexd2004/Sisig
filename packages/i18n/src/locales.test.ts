import { readdirSync } from 'fs';
import { join } from 'path';
import { DEFAULT_LOCALE } from './config';
import { isAppLocale, setAppLocale, i18n } from './instance';
import { NAMESPACES, SUPPORTED_LOCALES, resources } from './locales';

type Tree = { [key: string]: string | Tree };

// Plural suffixes differ by language (French adds _many), so compare keys without them.
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function keys(tree: Tree, prefix = ''): string[] {
  const all = Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [`${prefix}${key}`.replace(PLURAL_SUFFIX, '')]
      : keys(value, `${prefix}${key}.`)
  );
  return [...new Set(all)].sort();
}

const localesDir = join(__dirname, 'locales');
const folders = readdirSync(localesDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

// PLAT-09 AC4: a new language is a folder of resource files plus its registry entry.
describe('locale registry', () => {
  it('registers every folder under src/locales', () => {
    expect([...SUPPORTED_LOCALES].sort()).toEqual(folders);
  });

  it.each(folders)('%s has one JSON file per namespace', (folder) => {
    const files = readdirSync(join(localesDir, folder)).sort();
    expect(files).toEqual(NAMESPACES.map((ns) => `${ns}.json`).sort());
  });

  it('gives every other locale the en-CA keys (plural forms may differ)', () => {
    for (const locale of SUPPORTED_LOCALES) {
      for (const ns of NAMESPACES) {
        expect({ locale, ns, keys: keys(resources[locale][ns] as Tree) }).toEqual({
          locale,
          ns,
          keys: keys(resources[DEFAULT_LOCALE][ns] as Tree),
        });
      }
    }
  });

  it('falls back to en-CA for an unsupported locale', async () => {
    expect(isAppLocale('de-DE')).toBe(false);
    await setAppLocale('de-DE');
    expect(i18n.language).toBe(DEFAULT_LOCALE);
  });
});
