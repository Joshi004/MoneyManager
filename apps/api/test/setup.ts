import { applyD1Migrations } from 'cloudflare:test';
import { afterEach, beforeEach, vi } from 'vitest';
import { stubRates } from './helpers';
import { env } from 'cloudflare:workers';
import { seedStatements } from '../src/db/seed';

// Runs before each test file: schema + starter categories in a fresh, isolated database.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
await env.DB.batch(seedStatements('2026-01-01T00:00:00.000Z').map((s) => env.DB.prepare(s)));

// No test reaches the internet. By default the exchange-rate sources answer with synthetic
// current rates (as if the network worked); a test installs other answers, or an outage
// (`stubRates({})`), with stubRates() from helpers.ts.
beforeEach(() => {
  stubRates({
    jsdelivr: {
      date: new Date().toISOString().slice(0, 10),
      usd: { inr: 85.5, aed: 3.6725, eur: 0.9, gbp: 0.8 },
    },
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});
