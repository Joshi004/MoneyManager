/**
 * D1 access for the import script, through wrangler (no Worker CPU, R19): read queries as JSON,
 * and applying a SQL file. Reuses the API's wrangler helpers for targets and paths.
 */
import { spawnSync } from 'node:child_process';
import { apiDir, targetArgs, type Target } from '../../../apps/api/scripts/wrangler';

export { apiDir, rootDir, type Target } from '../../../apps/api/scripts/wrangler';

/** A ceiling per wrangler call, so a stuck child fails instead of blocking the caller. */
const WRANGLER_TIMEOUT_MS = 5 * 60_000;

/** Run a read query; returns its rows. */
export function d1Query<T = Record<string, unknown>>(target: Target, sql: string): T[] {
  const result = spawnSync(
    'pnpm',
    ['exec', 'wrangler', 'd1', 'execute', 'DB', ...targetArgs(target), '--command', sql, '--json'],
    {
      cwd: apiDir,
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
      timeout: WRANGLER_TIMEOUT_MS,
    },
  );
  if (result.status !== 0) {
    throw new Error(
      `wrangler d1 execute failed:\n${result.error?.message ?? ''}${result.stderr || result.stdout}`,
    );
  }
  // `--json` prints an array with one `{ results, success, meta }` per statement.
  const start = result.stdout.indexOf('[');
  const parsed = JSON.parse(result.stdout.slice(start)) as { results?: T[] }[];
  return parsed.flatMap((r) => r.results ?? []);
}

/**
 * Apply a SQL file. D1 doesn't document `--file` as atomic, so the file is written to be
 * re-runnable: every statement is an upsert or an idempotent update (SPEC v0.9).
 */
export function d1ApplyFile(target: Target, file: string): string {
  // `--json` keeps wrangler's per-statement output off the terminal; it's shown only on failure.
  const result = spawnSync(
    'pnpm',
    [
      'exec',
      'wrangler',
      'd1',
      'execute',
      'DB',
      ...targetArgs(target),
      '--file',
      file,
      '--yes',
      '--json',
    ],
    {
      cwd: apiDir,
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
      timeout: WRANGLER_TIMEOUT_MS,
    },
  );
  if (result.status !== 0) {
    throw new Error(
      `wrangler d1 execute --file failed:\n${result.error?.message ?? ''}${result.stderr || result.stdout}`,
    );
  }
  // The output's shape isn't documented (and differs for --remote): a count when it's readable.
  try {
    const parsed: unknown = JSON.parse(result.stdout.slice(result.stdout.indexOf('[')));
    if (Array.isArray(parsed)) return `${parsed.length} statements applied`;
  } catch {
    // fall through
  }
  return 'SQL file applied';
}
