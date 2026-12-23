/**
 * API server for end-to-end tests: a fresh, separate local database (never the owner's),
 * migrated and seeded, then `wrangler dev` on port 8799. Started by playwright.config.ts.
 */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { apiDir, migrateLocal, seedLocal } from './wrangler';

const PORT = process.env.E2E_API_PORT ?? '8799';
const persistTo = join(apiDir, '.wrangler', process.env.E2E_STATE ?? 'e2e-state');

rmSync(persistTo, { recursive: true, force: true });
migrateLocal(persistTo);
seedLocal(persistTo);

const child = spawn(
  'pnpm',
  [
    'exec',
    'wrangler',
    'dev',
    '--port',
    PORT,
    // Fixed, so groups running at the same time don't pick the same one.
    '--inspector-port',
    String(Number(PORT) + 1000),
    '--persist-to',
    persistTo,
    '--show-interactive-dev-session=false',
    // Tests run on localhost without a Cloudflare Access login.
    '--var',
    'ENVIRONMENT:development',
    // Fixed exchange rates instead of the internet (apps/api/src/lib/fx-sources.ts).
    '--var',
    'FX_SOURCE:fixture',
    // Fixed prices for Update prices (apps/api/src/lib/price-sources.ts).
    '--var',
    'PRICE_SOURCE:fixture',
    // Synthetic Kite holdings for the Kite check; nothing reaches Kite (apps/api/src/lib/kite.ts).
    '--var',
    'KITE_SOURCE:fixture',
  ],
  { cwd: apiDir, stdio: 'inherit' },
);
const stop = () => child.kill('SIGTERM');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code) => process.exit(code ?? 0));
