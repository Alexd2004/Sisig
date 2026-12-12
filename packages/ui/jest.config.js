const expoPreset = require('jest-expo/jest-preset');

module.exports = {
  ...expoPreset,
  testEnvironment: 'node',
  // Resolve Tamagui's native build (react-native condition), as Metro does on device.
  testEnvironmentOptions: {
    customExportConditions: ['react-native', 'require', 'default'],
  },
  // Keep the preset's setup files (they define __DEV__ and the native mocks) and add ours.
  setupFiles: [...(expoPreset.setupFiles ?? []), '<rootDir>/jest.setup.ts'],
  // The first test in a file pays for loading React Native and Tamagui. Under `pnpm test`
  // (every package in parallel) that has gone past Jest's 5 s default (seen once in ~15 runs).
  testTimeout: 15000,
  testMatch: ['**/*.(test|spec).(ts|tsx)'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm|(jest-)?react-native|@react-native|@testing-library|expo[^/]*|@expo/[^/]*)/)',
  ],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
};
