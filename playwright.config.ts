import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests: drive the real web app in Chrome against a real local API.
 * They use their own ports and a fresh database (apps/api/.wrangler/e2e-state),
 * so they never touch the data you use with `pnpm dev`.
 */
const API_PORT = '8799';
const WEB_PORT = '5199';

export default defineConfig({
  testDir: './e2e',
  // `pnpm screens` runs these with its own config (playwright.screens.config.ts).
  testIgnore: ['screens/**'],
  // One shared, fresh database per run: files run in order, one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Uses the installed Google Chrome, so no browser download is needed.
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
  ],
  webServer: [
    {
      command: 'pnpm --filter @mm/api e2e:server',
      url: `http://localhost:${API_PORT}/api/health`,
      env: { E2E_API_PORT: API_PORT, WRANGLER_HIDE_BANNER: 'true' },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // Its own port and database, so it may run beside `pnpm dev` (Vite 8 locks one per project).
      command: `pnpm --filter @mm/web exec vite --port ${WEB_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${WEB_PORT}`,
      env: { API_PORT },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
