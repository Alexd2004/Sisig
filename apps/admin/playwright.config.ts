// Added in QA-01. Playwright is the E2E tool for the admin web app
// (docs/TESTING.md). The admin app itself does not exist yet (ADM-01), so the
// only spec is a harness smoke test; ADM-01 enables `webServer` below and
// replaces e2e/smoke.spec.ts with tests against the real app.
import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  forbidOnly: isCI,
  // Flaky-test policy (docs/TESTING.md): one retry on CI (the E2E workflow), none locally.
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // ADM-01: start the admin app and point the tests at it, for example
  // webServer: { command: 'pnpm dev', url: 'http://localhost:5173', reuseExistingServer: !isCI },
  // use: { baseURL: 'http://localhost:5173' },
});
