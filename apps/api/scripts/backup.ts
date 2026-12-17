/**
 * Export the PRODUCTION database to a .sql file (wrangler d1 export). Read-only, but the export
 * briefly blocks other database requests, so run it when you're not using the app.
 * Usage: pnpm db:backup [--dir <folder>] [--keep <n>]
 *   --dir   where to write (default: backups/ in the repository; it is git-ignored, R10)
 *   --keep  keep only the newest n backups in that folder (default: keep all)
 */
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { rootDir, wrangler } from './wrangler';

function option(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const dir = resolve(option('--dir') ?? join(rootDir, 'backups'));
const keepArg = option('--keep');
const keep = keepArg === undefined ? undefined : Number.parseInt(keepArg, 10);
if (keep !== undefined && !(keep > 0)) {
  console.error('--keep must be a positive number');
  process.exit(1);
}

mkdirSync(dir, { recursive: true });

const pad = (n: number) => String(n).padStart(2, '0');
const now = new Date();
const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
let file = join(dir, `${day}.sql`);
if (existsSync(file)) file = join(dir, `${day}-${pad(now.getHours())}${pad(now.getMinutes())}.sql`);

wrangler(['d1', 'export', 'DB', '--remote', '--output', file]);
console.log(`Backup written to ${file}`);

if (keep !== undefined) {
  // Oldest first, by modification time (a same-day "…-HHMM.sql" sorts before "….sql" by name).
  const backups = readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}(-\d{4})?\.sql$/.test(f))
    .map((f) => ({ f, at: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => a.at - b.at || a.f.localeCompare(b.f))
    .map(({ f }) => f);
  for (const old of backups.slice(0, Math.max(0, backups.length - keep))) {
    rmSync(join(dir, old));
    console.log(`Removed old backup ${old}`);
  }
}
