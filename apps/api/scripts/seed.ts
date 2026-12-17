/**
 * Seed starter categories and default settings into the local D1 database.
 * Idempotent: safe to run repeatedly (INSERT OR IGNORE with fixed ids).
 * Usage: pnpm db:seed:local
 */
import { seedLocal } from './wrangler';

if (!process.argv.includes('--local')) {
  console.error('Only --local is supported in Phase 1. Production seeding arrives in Phase 2.');
  process.exit(1);
}
seedLocal();
