/**
 * Seed starter categories and default settings. Idempotent: safe to run repeatedly
 * (INSERT OR IGNORE with fixed ids), so it never changes or removes existing rows.
 * Usage: pnpm db:seed:local · pnpm db:seed:remote (production)
 */
import { LOCAL, REMOTE, seed } from './wrangler';

const args = process.argv.slice(2);
if (args.includes('--local')) {
  seed(LOCAL);
} else if (args.includes('--remote')) {
  console.log('Seeding the PRODUCTION database (adds only missing starter rows).');
  seed(REMOTE);
} else {
  console.error('Say which database: --local or --remote (production).');
  process.exit(1);
}
