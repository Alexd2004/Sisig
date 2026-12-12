// Mobile-only lint rules. Merged with the root .eslintrc.js (packages/config/eslint.config.js).
// Added in PLAT-09: user-facing text must come from the @sisig/i18n translation files.

// Props that carry user-facing text. jsx-no-literals ignores props (it cannot tell text from
// values like testID or route names), so these are checked separately.
const TEXT_PROPS =
  'title|label|placeholder|prompt|note|message|accessibilityLabel|accessibilityHint|headerTitle|tabBarLabel';
// Text keys inside navigator `options` / `screenOptions` objects.
const OPTION_TEXT_KEYS =
  'title|headerTitle|headerBackTitle|tabBarLabel|tabBarAccessibilityLabel|tabBarBadge';

// A string with at least one letter, either directly or as a branch of `a ? 'x' : 'y'` / `a ?? 'x'`.
// Letter-free strings (punctuation, separators) are not translatable text.
const TEXT = [
  'Literal[value=/[A-Za-z]/]',
  'TemplateLiteral:has(TemplateElement[value.raw=/[A-Za-z]/])',
];
const textIn = (parent) =>
  TEXT.flatMap((text) => [
    `${parent} > ${text}`,
    `${parent} > ConditionalExpression > ${text}`,
    `${parent} > LogicalExpression > ${text}`,
    `${parent} > BinaryExpression[operator='+'] ${text}`,
  ]).join(', ');

const MESSAGE = 'User-facing text must come from the translation files: use t() from @sisig/i18n.';

module.exports = {
  overrides: [
    {
      files: ['app/**/*.tsx', 'src/**/*.tsx'],
      excludedFiles: ['**/*.test.tsx'],
      rules: {
        'react/jsx-no-literals': [
          'error',
          {
            noStrings: true,
            ignoreProps: true,
            // Bare punctuation between interpolations is not translatable text.
            allowedStrings: ['•', '·', '-', '/', '|', ':', '(', ')'],
          },
        ],
        'no-restricted-syntax': [
          'error',
          // <Text title="Hi" />, title={'Hi'}, title={a ? 'Yes' : 'No'}
          {
            selector: `JSXAttribute[name.name=/^(${TEXT_PROPS})$/] > Literal[value=/[A-Za-z]/]`,
            message: MESSAGE,
          },
          {
            selector: textIn(
              `JSXAttribute[name.name=/^(${TEXT_PROPS})$/] > JSXExpressionContainer`
            ),
            message: MESSAGE,
          },
          // {a ? 'Yes' : 'No'} and {a ?? 'Guest'} as JSX children (jsx-no-literals misses these)
          {
            selector: textIn(
              ':matches(JSXElement, JSXFragment) > JSXExpressionContainer > ConditionalExpression'
            ),
            message: MESSAGE,
          },
          {
            selector: textIn(
              ':matches(JSXElement, JSXFragment) > JSXExpressionContainer > LogicalExpression'
            ),
            message: MESSAGE,
          },
          // <Stack.Screen options={{ title: 'Home' }} /> and screenOptions in the navigation shell
          {
            selector: textIn(
              `JSXAttribute[name.name=/^(options|screenOptions)$/] Property[key.name=/^(${OPTION_TEXT_KEYS})$/]`
            ),
            message: MESSAGE,
          },
        ],
      },
    },
  ],
};
