import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seedStatements } from '../src/db/seed';

/** The apps/api folder, so scripts work from any working directory. */
export const apiDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The repository root. */
export const rootDir = resolve(apiDir, '..', '..');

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

/** Run a wrangler command and return its output (stdout + stderr); exit on failure. */
export function wranglerOutput(args: string[]): string {
  const result = spawnSync('pnpm', ['exec', 'wrangler', ...args], {
    cwd: apiDir,
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (result.status !== 0) {
    console.error(output);
    console.error(`\nwrangler ${args.join(' ')} failed (exit ${result.status ?? 'unknown'})`);
    process.exit(result.status ?? 1);
  }
  return output;
}

/**
 * Which database a command targets: the production D1 database (`--remote`), or a local one
 * (`--local`, plus `--persist-to <dir>` for a separate local database such as the E2E one).
 */
export type Target = { remote: true } | { remote: false; persistTo?: string };

export const LOCAL: Target = { remote: false };
export const REMOTE: Target = { remote: true };

export function targetArgs(target: Target): string[] {
  if (target.remote) return ['--remote'];
  return target.persistTo ? ['--local', '--persist-to', target.persistTo] : ['--local'];
}

/** Apply all migrations. */
export function migrate(target: Target): void {
  wrangler(['d1', 'migrations', 'apply', 'DB', ...targetArgs(target)]);
}

/** Seed starter categories and default settings (idempotent: INSERT OR IGNORE, fixed ids). */
export function seed(target: Target): void {
  const dir = mkdtempSync(join(tmpdir(), 'mm-seed-'));
  const file = join(dir, 'seed.sql');
  try {
    writeFileSync(file, seedStatements(new Date().toISOString()).join('\n') + '\n');
    wrangler(['d1', 'execute', 'DB', ...targetArgs(target), '--file', file, '--yes']);
    console.log('Seeded starter categories and default settings.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Names of migrations not yet applied to the production database. */
export function pendingRemoteMigrations(): string[] {
  const out = wranglerOutput(['d1', 'migrations', 'list', 'DB', '--remote']);
  if (/No migrations to apply/i.test(out)) return [];
  // Otherwise wrangler prints a table with one migration file name per row.
  return [...out.matchAll(/(\d{4}_[\w-]+\.sql)/g)].map((m) => m[1]!);
}

/** Local-only helpers kept for the existing scripts. */
export const migrateLocal = (persistTo?: string) => migrate({ remote: false, persistTo });
export const seedLocal = (persistTo?: string) => seed({ remote: false, persistTo });
