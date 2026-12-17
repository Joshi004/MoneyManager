import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedStatements } from '../src/db/seed';

/** The apps/api folder, so scripts work from any working directory. */
export const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Run a wrangler command in apps/api, streaming its output; exit on failure. */
export function wrangler(args: string[]): void {
  const result = spawnSync('pnpm', ['exec', 'wrangler', ...args], {
    cwd: apiDir,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    console.error(`\nwrangler ${args.join(' ')} failed (exit ${result.status ?? 'unknown'})`);
    process.exit(result.status ?? 1);
  }
}

/** `--local`, plus `--persist-to <dir>` when using a separate local database (e.g. for E2E tests). */
export function localArgs(persistTo?: string): string[] {
  return persistTo ? ['--local', '--persist-to', persistTo] : ['--local'];
}

/** Apply all migrations to a local database. */
export function migrateLocal(persistTo?: string): void {
  wrangler(['d1', 'migrations', 'apply', 'DB', ...localArgs(persistTo)]);
}

/** Seed starter categories and default settings into a local database (idempotent). */
export function seedLocal(persistTo?: string): void {
  const dir = mkdtempSync(join(tmpdir(), 'mm-seed-'));
  const file = join(dir, 'seed.sql');
  try {
    writeFileSync(file, seedStatements(new Date().toISOString()).join('\n') + '\n');
    wrangler(['d1', 'execute', 'DB', ...localArgs(persistTo), '--file', file]);
    console.log('Seeded starter categories and default settings.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
