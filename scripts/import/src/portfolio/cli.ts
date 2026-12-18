/**
 * pnpm import:portfolio [--dry-run] [--remote] [--persist-to <dir>] [--config <file>] [--out <dir>]
 *
 * Imports the portfolio sheet (SPEC §6.6). Default target: the local dev database. `--remote`
 * writes to production after a typed confirmation and `pnpm db:backup` (R7). Real figures go only
 * to the report in `data/import/out/` (R10); the terminal shows counts.
 */
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { rootDir, type Target } from '../d1';
import { LayoutError } from '../read-xlsx';
import { runPortfolioImport } from './run';

const { values } = parseArgs({
  // pnpm may pass a literal `--` through.
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    'dry-run': { type: 'boolean', default: false },
    remote: { type: 'boolean', default: false },
    'persist-to': { type: 'string' },
    config: { type: 'string', default: join(rootDir, 'data', 'import', 'portfolio-config.json') },
    out: { type: 'string' },
  },
});

if (values.remote && values['persist-to']) {
  console.error('--remote and --persist-to can’t be combined.');
  process.exit(2);
}
/** Paths are relative to where the command was typed (pnpm runs scripts in the package folder). */
const fromCaller = (p: string) => resolve(process.env.INIT_CWD ?? process.cwd(), p);

const target: Target = values.remote
  ? { remote: true }
  : {
      remote: false,
      ...(values['persist-to'] ? { persistTo: fromCaller(values['persist-to']) } : {}),
    };

async function confirmProduction() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(
    'This writes the portfolio import to PRODUCTION. Type IMPORT to continue: ',
  );
  rl.close();
  if (answer.trim() !== 'IMPORT') {
    console.error('Cancelled.');
    process.exit(1);
  }
  console.log('Backing up production first (R7)…');
  const backup = spawnSync('pnpm', ['db:backup'], { cwd: rootDir, stdio: 'inherit' });
  if (backup.status !== 0) {
    console.error('The backup failed: nothing was imported.');
    process.exit(1);
  }
}

try {
  const result = await runPortfolioImport({
    configPath: fromCaller(values.config),
    dryRun: values['dry-run'],
    target,
    ...(values.out ? { outDir: fromCaller(values.out) } : {}),
    ...(values.remote ? { beforeApply: confirmProduction } : {}),
  });
  if (!result.ok) {
    console.error(
      result.errors.length
        ? `Not imported: ${result.errors.length} problem(s), listed in the report.`
        : 'Not imported: see the report.',
    );
    process.exit(1);
  }
} catch (err) {
  // Layout and config errors name rows and columns, never amounts.
  if (
    err instanceof LayoutError ||
    err instanceof RangeError ||
    (err instanceof Error && err.name === 'ZodError')
  ) {
    console.error(err.message);
    process.exit(1);
  }
  throw err;
}
