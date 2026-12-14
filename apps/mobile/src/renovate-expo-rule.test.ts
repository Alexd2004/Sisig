import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';

/**
 * Added in DEVOPS-08. Guards the Renovate "Expo SDK" rules in renovate.json.
 *
 * Packages whose versions are set by the installed Expo SDK must only change through
 * `expo install --fix` in an SDK-upgrade ticket, never one Renovate PR at a time.
 * This test fails when a workspace depends on such a package and the rule does not cover it,
 * when the rule disables a package Expo does not manage, or when the rule stops being the
 * last (overriding) rule. See docs/DEPENDENCY-UPDATES.md.
 */
const REPO_ROOT = join(__dirname, '..', '..', '..');
const EXPO_RULE_GROUP = 'Expo SDK';
const MOBILE_TYPESCRIPT_RULE_GROUP = 'Expo SDK (mobile TypeScript)';

// Coupled to the SDK but not listed in expo/bundledNativeModules.json.
const SDK_COUPLED = [
  'expo',
  'babel-preset-expo',
  'expo-doctor',
  '@types/react',
  '@types/react-native',
  'react-test-renderer',
  // Pinned to the version react-native uses; Metro needs it to bundle image imports (DSGN-07).
  '@react-native/assets-registry',
];

type PackageRule = {
  groupName?: string;
  matchFileNames?: string[];
  matchPackageNames?: string[];
  enabled?: boolean;
};

type Manifest = Partial<
  Record<'dependencies' | 'devDependencies' | 'peerDependencies', Record<string, string>>
>;

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function workspaceManifestPaths(): string[] {
  const nested = ['apps', 'packages'].flatMap((dir) =>
    readdirSync(join(REPO_ROOT, dir)).map((name) => join(REPO_ROOT, dir, name, 'package.json'))
  );
  return [join(REPO_ROOT, 'package.json'), ...nested].filter((path) => existsSync(path));
}

function workspaceDependencyNames(): Set<string> {
  const names = new Set<string>();
  for (const path of workspaceManifestPaths()) {
    const manifest = readJson<Manifest>(path);
    for (const field of ['dependencies', 'devDependencies', 'peerDependencies'] as const) {
      Object.keys(manifest[field] ?? {}).forEach((name) => names.add(name));
    }
  }
  return names;
}

/**
 * Renovate matches matchPackageNames entries as exact names or minimatch globs.
 * The rule only uses `name`, `prefix*` and `@scope/*` shapes; anything else fails loudly
 * so this matcher never silently disagrees with Renovate.
 */
function matchesPattern(name: string, pattern: string): boolean {
  if (!pattern.includes('*')) {
    return name === pattern;
  }
  if (!/^[@a-z0-9./-]+\*$/.test(pattern)) {
    throw new Error(`Unsupported pattern shape in the Expo SDK rule: ${pattern}`);
  }
  const prefix = pattern.slice(0, -1);
  return name.startsWith(prefix) && !name.slice(prefix.length).includes('/');
}

describe('Renovate Expo SDK rule', () => {
  const config = readJson<{ packageRules: PackageRule[] }>(join(REPO_ROOT, 'renovate.json'));
  const rules = config.packageRules;
  const expoRule = rules.find((rule) => rule.groupName === EXPO_RULE_GROUP);
  const patterns = expoRule?.matchPackageNames ?? [];
  const isCovered = (name: string) => patterns.some((pattern) => matchesPattern(name, pattern));

  const bundled = readJson<Record<string, string>>(
    require.resolve('expo/bundledNativeModules.json')
  );
  const expoManaged = new Set([...Object.keys(bundled), ...SDK_COUPLED]);
  const dependencies = [...workspaceDependencyNames()];

  it('exists, is disabled, and is the last package rule', () => {
    expect(expoRule).toBeDefined();
    expect(expoRule?.enabled).toBe(false);
    expect(rules[rules.length - 1]).toBe(expoRule);
  });

  it('is not re-enabled by any other rule', () => {
    expect(rules.filter((rule) => rule.enabled === true)).toEqual([]);
  });

  it('covers every Expo-managed package the workspaces depend on', () => {
    const uncovered = dependencies.filter((name) => expoManaged.has(name) && !isCovered(name));
    expect(uncovered.sort()).toEqual([]);
  });

  it('does not disable workspace packages that Expo does not manage', () => {
    const overreach = dependencies.filter((name) => isCovered(name) && !expoManaged.has(name));
    expect(overreach.sort()).toEqual([]);
  });

  it('keeps the mobile app TypeScript version pinned to the SDK', () => {
    const rule = rules.find((r) => r.groupName === MOBILE_TYPESCRIPT_RULE_GROUP);
    expect(rule).toMatchObject({
      matchFileNames: ['apps/mobile/package.json'],
      matchPackageNames: ['typescript'],
      enabled: false,
    });
  });

  it('matcher agrees with Renovate glob semantics for the shapes it allows', () => {
    expect(matchesPattern('expo-router', 'expo-*')).toBe(true);
    expect(matchesPattern('expo', 'expo-*')).toBe(false);
    expect(matchesPattern('@expo/vector-icons', '@expo/*')).toBe(true);
    expect(matchesPattern('@expo-google-fonts/inter', '@expo/*')).toBe(false);
    expect(() => matchesPattern('x', '@scope/**')).toThrow();
  });
});
