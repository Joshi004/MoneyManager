/**
 * Delete the LOCAL D1 database and recreate it: migrate, then seed.
 * Never touches production. Usage: pnpm db:reset:local
 */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { apiDir, migrateLocal, seedLocal } from './wrangler';

const d1State = join(apiDir, '.wrangler', 'state', 'v3', 'd1');
rmSync(d1State, { recursive: true, force: true });
console.log(`Deleted local database state in ${d1State}`);

migrateLocal();
seedLocal();
