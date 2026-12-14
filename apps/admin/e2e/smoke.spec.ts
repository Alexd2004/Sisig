// Added in QA-01. Harness smoke test only: it proves Playwright, Chromium and
// the nightly CI job work. It does NOT test the admin app, which does not exist
// yet. ADM-01 deletes this file and adds tests that load the real app.
import { expect, test } from '@playwright/test';

test('Playwright harness renders a page and finds it by role', async ({ page }) => {
  await page.setContent('<main><h1>Sisig admin</h1><button type="button">Sign in</button></main>');

  await expect(page.getByRole('heading', { name: 'Sisig admin' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled();
});
