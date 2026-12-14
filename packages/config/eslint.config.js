// UXQ-08: screens trigger haptics only through useHaptics().play() from @sisig/ui.
// The expo-haptics implementation (apps/mobile/src/haptics/expoHaptics.ts) is the one exception.
const hapticsWrapperOnly = [
  'error',
  {
    paths: [
      {
        name: 'expo-haptics',
        message: 'Use useHaptics().play(event) from @sisig/ui (docs/HAPTICS.md).',
      },
      {
        name: 'react-native',
        importNames: ['Vibration'],
        message: 'Use useHaptics().play(event) from @sisig/ui (docs/HAPTICS.md).',
      },
    ],
  },
];

module.exports = {
  extends: ['expo'],
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
  env: {
    es2021: true,
  },
  rules: {
    'import/no-unresolved': 'off', // workspace packages resolve to unbuilt dist/ in CI; tsc covers resolution
    'no-console': 'warn',
    'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    'no-restricted-imports': hapticsWrapperOnly,
  },
  overrides: [
    {
      files: ['*.ts', '*.tsx'],
      parser: '@typescript-eslint/parser',
      extends: ['expo', 'plugin:@typescript-eslint/recommended'],
      rules: {
        'import/no-unresolved': 'off',
        '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
        'no-restricted-imports': hapticsWrapperOnly,
      },
    },
    {
      // The wrapper itself, and tests that mock expo-haptics. Turning the rule off here
      // lifts every no-restricted-imports entry for these files, not only the haptics ones.
      // Paths are relative to the root .eslintrc.js that extends this config.
      files: ['apps/mobile/src/haptics/expoHaptics.ts', '**/*.test.ts', '**/*.test.tsx'],
      rules: { 'no-restricted-imports': 'off' },
    },
  ],
};
