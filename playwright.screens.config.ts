import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/**
 * `pnpm screens` (UX_PLAN U3.9, DESIGN.md §24): every page and the component gallery at
 * 430 × 932 (phone, touch), 834 × 1194 (tablet, touch; the icon rail, U4) and 1440 × 900
 * (desktop), light and dark, with an axe check on each, one `main` and one `h1` per page, and
 * 44 px touch targets on the phone and tablet (U16.1).
 * Images go to test-results/screens/<phone|tablet|desktop>-<light|dark>/<page>.png. Uses the E2E
 * servers and their fresh database, seeded with made-up data (R10), never the owner's.
 */
const phone = {
  ...devices['Desktop Chrome'],
  channel: 'chrome',
  viewport: { width: 430, height: 932 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const tablet = {
  ...devices['Desktop Chrome'],
  channel: 'chrome',
  viewport: { width: 834, height: 1194 },
  deviceScaleFactor: 2,
  hasTouch: true,
};
const desktop = {
  ...devices['Desktop Chrome'],
  channel: 'chrome',
  viewport: { width: 1440, height: 900 },
};

export default defineConfig({
  ...base,
  testDir: './e2e/screens',
  testIgnore: [],
  reporter: [['list']],
  outputDir: 'test-results/screens-output',
  timeout: 60_000,
  // Times as the owner sees them (IST), whatever the machine's zone.
  use: { ...base.use, screenshot: 'off', trace: 'off', timezoneId: 'Asia/Kolkata' },
  projects: [
    { name: 'seed', testMatch: /seed\.setup\.ts/, use: desktop },
    ...(['phone', 'tablet', 'desktop'] as const).flatMap((size) =>
      (['light', 'dark'] as const).map((scheme) => ({
        name: `${size}-${scheme}`,
        testMatch: /pages\.spec\.ts/,
        dependencies: ['seed'],
        use: {
          ...(size === 'phone' ? phone : size === 'tablet' ? tablet : desktop),
          colorScheme: scheme,
        },
      })),
    ),
  ],
});
