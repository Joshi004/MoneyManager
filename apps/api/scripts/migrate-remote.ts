/**
 * Apply pending migrations to the PRODUCTION database, taking a backup first (R7).
 * Usage: pnpm db:migrate:remote
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { apiDir, migrate, pendingRemoteMigrations, REMOTE } from './wrangler';

const pending = pendingRemoteMigrations();
if (pending.length === 0) {
  console.log('Production database is up to date: no migrations to apply.');
  process.exit(0);
}
console.log(`Pending production migrations: ${pending.join(', ')}`);

console.log('Taking a backup first (R7)…');
const backup = spawnSync('pnpm', ['exec', 'tsx', join('scripts', 'backup.ts')], {
  cwd: apiDir,
  stdio: 'inherit',
});
if (backup.status !== 0) {
  console.error('Backup failed, so no migrations were applied.');
  process.exit(1);
}

migrate(REMOTE);
