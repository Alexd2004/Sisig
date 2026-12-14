import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

/**
 * UXQ-08 AC: screens trigger haptics only through useHaptics() from @sisig/ui.
 * ESLint's no-restricted-imports covers static imports; this grep also catches require(),
 * dynamic import() and Vibration reached through a namespace import.
 */
const REPO_ROOT = join(__dirname, '..', '..', '..', '..');
const WRAPPER = 'apps/mobile/src/haptics/expoHaptics.ts';
// The module name in quotes, or Vibration used as code (`Vibration.vibrate`, `{ Vibration }`,
// `Vibration as V`), so the word in a comment does not count.
const DIRECT_HAPTICS = /['"`]expo-haptics['"`]|\bVibration\s*(?:[.,}]|as\b)/;
// Screens name the interaction with play(event); the primitives are for kit components.
// A heuristic guardrail: matches `haptics.impactLight(` and `const { impactLight } = useHaptics()`.
// An unrelated API with a `.selection(` method would also match; rename or exempt it here.
const PRIMITIVE_CALL =
  /\.(?:selection|impactLight|notification\w+)\s*\(|\{[^}]*\b(?:selection|impactLight|notification\w+)\b[^}]*\}\s*=\s*useHaptics/;
const SOURCE_FILE = /\.(ts|tsx|js|jsx)$/;
const TEST_FILE = /\.test\.(ts|tsx)$/;

function listSourceFiles(dir: string): string[] {
  return readdirSync(join(REPO_ROOT, dir)).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(join(REPO_ROOT, path)).isDirectory()) {
      return listSourceFiles(path);
    }
    return SOURCE_FILE.test(entry) && !TEST_FILE.test(entry) ? [path] : [];
  });
}

function offenders(files: string[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(readFileSync(join(REPO_ROOT, file), 'utf8')));
}

const appFiles = ['apps/mobile/app', 'apps/mobile/src'].flatMap(listSourceFiles);
const kitFiles = listSourceFiles('packages/ui/src');

describe('haptics wrapper', () => {
  it('is the only source that touches expo-haptics or Vibration', () => {
    const scanned = [...appFiles, ...kitFiles].filter((file) => file !== WRAPPER);
    expect(offenders(scanned, DIRECT_HAPTICS)).toEqual([]);
  });

  it('is used through play(event) in the app, never through the primitives', () => {
    const screens = appFiles.filter((file) => !file.startsWith('apps/mobile/src/haptics/'));
    expect(offenders(screens, PRIMITIVE_CALL)).toEqual([]);
  });

  it('scans the right folders (guards against a wrong root)', () => {
    expect(appFiles).toContain(WRAPPER);
    expect(appFiles).toContain('apps/mobile/app/_layout.tsx');
    expect(kitFiles).toContain('packages/ui/src/haptics/HapticsProvider.tsx');
  });

  it('flags code uses of Vibration but not the word in a comment', () => {
    expect(DIRECT_HAPTICS.test("import { Vibration } from 'react-native';")).toBe(true);
    expect(DIRECT_HAPTICS.test('RN.Vibration.vibrate(10);')).toBe(true);
    expect(DIRECT_HAPTICS.test("const H = require('expo-haptics');")).toBe(true);
    expect(DIRECT_HAPTICS.test('// the OS Vibration & haptics setting')).toBe(false);
  });

  it('flags primitive calls and destructured primitives, not play()', () => {
    expect(PRIMITIVE_CALL.test('haptics.impactLight();')).toBe(true);
    expect(PRIMITIVE_CALL.test('const { notificationSuccess } = useHaptics();')).toBe(true);
    expect(PRIMITIVE_CALL.test("useHaptics().play('pointsEarned');")).toBe(false);
    expect(PRIMITIVE_CALL.test('const { play } = useHaptics();')).toBe(false);
  });
});
