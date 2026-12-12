import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import { i18n } from '@sisig/i18n';

/**
 * Every translation key the app and the shared UI kit use must exist in the en-CA resources.
 * A missing key renders the raw key string with no error, so this catches typos (PLAT-09).
 */
const APP_ROOT = join(__dirname, '..', '..');
const SCANNED = [
  { dir: join(APP_ROOT, 'app'), ns: 'shell' },
  { dir: join(APP_ROOT, 'src'), ns: 'shell' },
  { dir: join(APP_ROOT, '..', '..', 'packages', 'ui', 'src'), ns: 'ui' },
];
// t('key'), t('key', ...), and the sample-data keys `labelKey` / `nameKey` (for example
// `labelKey: 'more.items.about'`). Only single-quoted keys are found; Prettier enforces them.
// packages/ui is scanned here too (namespace `ui`) because it has no translation-key test of its own.
const KEY_USE = /\bt\(\s*'([^']+)'|\b(?:labelKey|nameKey):\s*'([^']+)'/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      return sourceFiles(path);
    }
    return /\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [path] : [];
  });
}

function usedKeys(): { file: string; ns: string; key: string }[] {
  return SCANNED.flatMap(({ dir, ns }) =>
    sourceFiles(dir).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(KEY_USE)].map((match) => ({
        file: relative(APP_ROOT, file),
        ns,
        key: match[1] ?? match[2],
      }))
    )
  );
}

describe('translation keys', () => {
  it('finds the keys used by the shell and the UI kit', () => {
    expect(usedKeys().length).toBeGreaterThan(50);
  });

  it('uses only keys that exist in the en-CA resources', () => {
    const missing = usedKeys().filter(
      ({ ns, key }) =>
        !i18n.exists(key, { ns, lng: 'en-CA' }) &&
        !i18n.exists(`${key}_other`, { ns, lng: 'en-CA' })
    );
    expect(missing).toEqual([]);
  });
});
