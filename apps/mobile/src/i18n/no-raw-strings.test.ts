import { join } from 'path';

// eslint 8 ships no type declarations and @types/eslint is not installed; type only what is used.
interface LintMessage {
  ruleId: string | null;
  message: string;
}
interface ESLintApi {
  lintText(code: string, options: { filePath: string }): Promise<{ messages: LintMessage[] }[]>;
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ESLint } = require('eslint') as { ESLint: new (options: { cwd: string }) => ESLintApi };

/**
 * PLAT-09 AC1: lint flags raw string literals in JSX in apps/mobile.
 * Runs the real ESLint config (apps/mobile/.eslintrc.js merged with the root config).
 */
const APP_ROOT = join(__dirname, '..', '..');
const eslint = new ESLint({ cwd: APP_ROOT });

async function ruleIds(code: string, file = 'app/probe.tsx'): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(APP_ROOT, file) });
  return result.messages.map((message) => message.ruleId ?? message.message);
}

const header =
  "import { Text } from 'react-native';\nimport { useTranslation } from '@sisig/i18n';\n";

describe('raw JSX string lint (apps/mobile)', () => {
  it('flags a raw string as JSX text', async () => {
    const ids = await ruleIds(`${header}export function P() { return <Text>Hello</Text>; }\n`);
    expect(ids).toContain('react/jsx-no-literals');
  });

  it('flags a raw string in a text prop', async () => {
    const ids = await ruleIds(
      `${header}export function P() { return <Text accessibilityLabel="Hello">{1}</Text>; }\n`
    );
    expect(ids).toContain('no-restricted-syntax');
  });

  it.each([
    ['a ternary in children', "<Text>{a ? 'Yes' : 'No'}</Text>"],
    ['a fallback in children', "<Text>{a ?? 'Guest'}</Text>"],
    ['a ternary in a text prop', "<Text accessibilityLabel={a ? 'Hide' : 'Show'}>{1}</Text>"],
    ['a template literal in a text prop', '<Text accessibilityLabel={`Hi ${a}`}>{1}</Text>'],
    ['string concatenation in a text prop', "<Text accessibilityLabel={'Hi ' + a}>{1}</Text>"],
    [
      'three-part concatenation in a text prop',
      "<Text accessibilityLabel={'Hello ' + a + '.'}>{1}</Text>",
    ],
    ['a navigator option title', '<Stack.Screen name="x" options={{ title: \'Home\' }} />'],
    [
      'a screenOptions tab label',
      "<Tabs screenOptions={{ tabBarAccessibilityLabel: 'Home tab' }} />",
    ],
  ])('flags %s', async (_case, jsx) => {
    const ids = await ruleIds(
      `${header}declare const a: string | null; declare const Stack: any; declare const Tabs: any;\nexport function P() { return ${jsx}; }\n`
    );
    expect(ids).toContain('no-restricted-syntax');
  });

  it('allows letter-free strings and non-text values in conditionals', async () => {
    const ids = await ruleIds(
      `${header}declare const a: string; declare const Icon: any;\nexport function P() { return <Text accessibilityLabel={\`\${a} · \${a}\`}>{a ? '·' : '-'}<Icon name={a ? 'logout' : 'login'} /></Text>; }\n`
    );
    expect(ids).not.toContain('no-restricted-syntax');
    expect(ids).not.toContain('react/jsx-no-literals');
  });

  it('allows text from t()', async () => {
    const ids = await ruleIds(
      `${header}export function P() { const { t } = useTranslation(); return <Text accessibilityLabel={t('a')}>{t('b')}</Text>; }\n`
    );
    expect(ids).not.toContain('react/jsx-no-literals');
    expect(ids).not.toContain('no-restricted-syntax');
  });

  it('allows non-text props such as testID', async () => {
    const ids = await ruleIds(
      `${header}export function P() { const { t } = useTranslation(); return <Text testID="probe">{t('b')}</Text>; }\n`
    );
    expect(ids).toEqual([]);
  });

  it('does not apply to test files', async () => {
    const ids = await ruleIds(
      `${header}export function P() { return <Text>Hello</Text>; }\n`,
      'src/probe.test.tsx'
    );
    expect(ids).not.toContain('react/jsx-no-literals');
  });
});
