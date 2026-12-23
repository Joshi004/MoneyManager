import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests: drive the real web app in Chrome against a real local API.
 * They use their own ports and a fresh database (apps/api/.wrangler/e2e-state),
 * so they never touch the data you use with `pnpm dev`.
 */
// `pnpm test:e2e:parallel` (scripts/e2e-parallel.mjs) gives each group its own ports and database.
const API_PORT = process.env.E2E_API_PORT ?? '8799';
const WEB_PORT = process.env.E2E_WEB_PORT ?? '5199';
const STATE = process.env.E2E_STATE ?? 'e2e-state';
const GROUP = process.env.E2E_GROUP;

export default defineConfig({
  testDir: './e2e',
  // `pnpm screens` runs these with its own config (playwright.screens.config.ts).
  testIgnore: ['screens/**'],
  // One shared, fresh database per run: files run in order, one at a time.
  fullyParallel: false,
  workers: 1,
  ...(GROUP ? { outputDir: `test-results/${GROUP}` } : {}),
  forbidOnly: Boolean(process.env.CI),
  reporter: [
    ['list'],
    ['html', { open: 'never', ...(GROUP ? { outputFolder: `playwright-report/${GROUP}` } : {}) }],
  ],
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
      env: { E2E_API_PORT: API_PORT, E2E_STATE: STATE, WRANGLER_HIDE_BANNER: 'true' },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // Its own port and database, so it may run beside `pnpm dev` (Vite 8 locks one per project).
      command: `pnpm --filter @mm/web exec vite --port ${WEB_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${WEB_PORT}`,
      env: { API_PORT, ...(GROUP ? { VITE_CACHE_DIR: `node_modules/.vite-${GROUP}` } : {}) },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
