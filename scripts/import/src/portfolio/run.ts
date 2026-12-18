/**
 * The portfolio import (SPEC §6.6, Phase 7.5): read → build → verify → write the report and SQL
 * → (unless a dry run) check the target, apply, read back. Everything it writes stays in the
 * config's `out/` folder (R10); the terminal gets counts only.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import {
  PortfolioConfigSchema,
  buildPortfolioBatch,
  newId,
  nowIso,
  type PortfolioBatch,
} from '@mm/core';
import { d1ApplyFile, d1Query, type Target } from '../d1';
import {
  PORTFOLIO_READ_BACK_QUERIES,
  PORTFOLIO_TARGET_QUERIES,
  checkPortfolioTarget,
  comparePortfolioReadBack,
} from './checks';
import { readPortfolioSheet } from './read';
import { portfolioReportMarkdown, portfolioTerminalSummary } from './report';
import { portfolioSql } from './sql';

export interface PortfolioRunOptions {
  configPath: string;
  dryRun: boolean;
  target: Target;
  /** Where the report and SQL go (default: `<config folder>/out`). */
  outDir?: string;
  /** Before applying to production: confirmation and backup (cli.ts). */
  beforeApply?: () => Promise<void> | void;
  log?: (line: string) => void;
}

export interface PortfolioRunResult {
  ok: boolean;
  batch: PortfolioBatch;
  outDir: string;
  errors: string[];
  warnings: string[];
}

const sha256 = (key: string) => new Uint8Array(createHash('sha256').update(key).digest());

export async function runPortfolioImport(opts: PortfolioRunOptions): Promise<PortfolioRunResult> {
  const log = opts.log ?? ((l: string) => console.log(l));
  const startedAt = nowIso();
  const configPath = resolve(opts.configPath);
  const configDir = dirname(configPath);
  const config = PortfolioConfigSchema.parse(JSON.parse(readFileSync(configPath, 'utf8')));
  const file = resolve(configDir, config.file);

  const batch = buildPortfolioBatch(await readPortfolioSheet(file), config, sha256);
  const outDir = resolve(opts.outDir ?? join(configDir, 'out'));
  mkdirSync(outDir, { recursive: true });
  const errors = [...batch.report.errors];
  const warnings = [...batch.report.warnings];

  if (!opts.dryRun && batch.report.ok) {
    const n = (sql: string) => d1Query<{ n: number }>(opts.target, sql)[0]?.n ?? 0;
    const tables = n(PORTFOLIO_TARGET_QUERIES.tables);
    const check = checkPortfolioTarget(batch, {
      tables,
      ownInstruments:
        tables === 4 ? d1Query(opts.target, PORTFOLIO_TARGET_QUERIES.ownInstruments) : [],
      ownTrades: tables === 4 ? n(PORTFOLIO_TARGET_QUERIES.ownTrades) : 0,
    });
    errors.push(...check.errors);
    warnings.push(...check.warnings);
  }

  const generatedAt = nowIso();
  writeFileSync(
    join(outDir, 'portfolio-report.md'),
    portfolioReportMarkdown(batch, { generatedAt, priceDate: config.priceDate, errors, warnings }),
  );
  const batchId = newId();
  const sqlFile = join(outDir, 'portfolio-import.sql');
  writeFileSync(
    sqlFile,
    portfolioSql(batch, {
      batchId,
      now: generatedAt,
      startedAt,
      sourceHashes: {
        [basename(file)]: createHash('sha256').update(readFileSync(file)).digest('hex'),
      },
    }),
  );
  log(portfolioTerminalSummary(batch, errors));
  if (warnings.length) log(`  ${warnings.length} warning(s): see the report`);
  log(`Report and SQL: ${outDir}`);

  const ok = batch.report.ok && errors.length === 0;
  if (!ok || opts.dryRun) return { ok, batch, outDir, errors, warnings };

  await opts.beforeApply?.();
  log(d1ApplyFile(opts.target, sqlFile));
  const differences = comparePortfolioReadBack(
    batch,
    d1Query<Record<string, number>>(opts.target, PORTFOLIO_READ_BACK_QUERIES.counts(batchId))[0] ??
      {},
    d1Query(opts.target, PORTFOLIO_READ_BACK_QUERIES.folios(batchId)),
  );
  if (differences.length) {
    errors.push(...differences);
    log(
      `Read-back found ${differences.length} difference(s): run the import again (it's safe to repeat).`,
    );
    writeFileSync(join(outDir, 'portfolio-read-back.txt'), differences.join('\n') + '\n');
    return { ok: false, batch, outDir, errors, warnings };
  }
  log('Applied and read back: the database matches the batch.');
  return { ok: true, batch, outDir, errors, warnings };
}
