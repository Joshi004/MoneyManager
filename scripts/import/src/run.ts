/**
 * The history import (SPEC §6.5): read → build → verify → write the report and SQL → (unless a
 * dry run) check the target, apply, read back. Everything it writes stays in the config's
 * `out/` folder (R10); the terminal gets counts only.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import {
  ImportConfigSchema,
  buildImportBatch,
  lastDayOfMonth,
  newId,
  nowIso,
  type ImportBatch,
} from '@mm/core';
import { READ_BACK_QUERIES, TARGET_QUERIES, checkTarget, compareReadBack } from './checks';
import { d1ApplyFile, d1Query, type Target } from './d1';
import { readCashRows, readExpenseRows } from './read-xlsx';
import { reportMarkdown, terminalSummary } from './report';
import { batchSql } from './sql';

export interface RunOptions {
  configPath: string;
  dryRun: boolean;
  target: Target;
  /** Where the report and SQL go (default: `<config folder>/out`). */
  outDir?: string;
  /** Before applying to production: confirmation and backup (cli.ts). */
  beforeApply?: () => Promise<void> | void;
  log?: (line: string) => void;
}

export interface RunResult {
  ok: boolean;
  batch: ImportBatch;
  outDir: string;
  errors: string[];
  warnings: string[];
}

const sha256 = (key: string) => new Uint8Array(createHash('sha256').update(key).digest());

export async function runImport(opts: RunOptions): Promise<RunResult> {
  const log = opts.log ?? ((l: string) => console.log(l));
  const startedAt = nowIso();
  const configPath = resolve(opts.configPath);
  const configDir = dirname(configPath);
  const config = ImportConfigSchema.parse(JSON.parse(readFileSync(configPath, 'utf8')));
  const cashFile = join(configDir, config.files.cashSheet);
  const expenseFile = join(configDir, config.files.expenses);

  const cashRows = await readCashRows(
    cashFile,
    config.cashSheet.tab,
    config.cashSheet.accounts.map((a) => a.column),
  );
  const expenseRows = await readExpenseRows(expenseFile);
  const batch = buildImportBatch(cashRows, expenseRows, config, sha256);

  const outDir = resolve(opts.outDir ?? join(configDir, 'out'));
  mkdirSync(outDir, { recursive: true });
  const errors = [...batch.report.errors];
  const warnings: string[] = [];

  // The target's state matters only when applying (a dry run touches no database).
  if (!opts.dryRun && batch.report.ok) {
    const first = batch.report.firstMonth!;
    const last = batch.report.lastMonth!;
    const check = checkTarget(batch, {
      closes: d1Query(opts.target, TARGET_QUERIES.closes),
      ownLabels: d1Query<{ name: string }>(opts.target, TARGET_QUERIES.ownLabels).map(
        (r) => r.name,
      ),
      ownAccounts: d1Query<{ name: string }>(opts.target, TARGET_QUERIES.ownAccounts).map(
        (r) => r.name,
      ),
      manualTransactions:
        d1Query<{ n: number }>(
          opts.target,
          TARGET_QUERIES.manualTransactions(`${first}-01`, lastDayOfMonth(last)),
        )[0]?.n ?? 0,
    });
    errors.push(...check.errors);
    warnings.push(...check.warnings);
  }

  const generatedAt = nowIso();
  writeFileSync(
    join(outDir, 'report.md'),
    reportMarkdown(
      { ...batch.report, errors },
      { base: config.baseCurrency, generatedAt, warnings },
    ),
  );
  const batchId = newId();
  const sqlFile = join(outDir, 'import.sql');
  writeFileSync(
    sqlFile,
    batchSql(batch, {
      batchId,
      now: generatedAt,
      startedAt,
      sourceHashes: {
        [basename(cashFile)]: createHash('sha256').update(readFileSync(cashFile)).digest('hex'),
        [basename(expenseFile)]: createHash('sha256')
          .update(readFileSync(expenseFile))
          .digest('hex'),
      },
    }),
  );
  log(terminalSummary({ ...batch.report, errors }));
  if (warnings.length) log(`  ${warnings.length} warning(s): see the report`);
  log(`Report and SQL: ${outDir}`);

  const ok = batch.report.ok && errors.length === 0;
  if (!ok || opts.dryRun) return { ok, batch, outDir, errors, warnings };

  await opts.beforeApply?.();
  log(d1ApplyFile(opts.target, sqlFile));
  const differences = compareReadBack(
    batch,
    d1Query<Record<string, number>>(opts.target, READ_BACK_QUERIES.counts(batchId))[0] ?? {},
    d1Query(opts.target, READ_BACK_QUERIES.sums(batchId)),
  );
  if (differences.length) {
    errors.push(...differences);
    log(
      `Read-back found ${differences.length} difference(s): run the import again (it's safe to repeat).`,
    );
    writeFileSync(join(outDir, 'read-back.txt'), differences.join('\n') + '\n');
    return { ok: false, batch, outDir, errors, warnings };
  }
  log('Applied and read back: the database matches the batch.');
  return { ok: true, batch, outDir, errors, warnings };
}
