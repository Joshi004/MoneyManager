/**
 * The portfolio import on the owner's real workbook (7.5). Local only: skipped when
 * `data/import/portfolio-config.json` is absent (R10). It prints counts, never amounts or names;
 * details go to a throwaway report folder.
 */
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runPortfolioImport } from './run';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const configPath = join(root, 'data', 'import', 'portfolio-config.json');

describe.skipIf(!existsSync(configPath))('the real portfolio workbook (local only)', () => {
  it('every holding and total matches the sheet', async () => {
    const r = await runPortfolioImport({
      configPath,
      dryRun: true,
      target: { remote: false },
      outDir: mkdtempSync(join(tmpdir(), 'mm-real-portfolio-')),
      log: () => {},
    });
    const { holdings, totals, counts } = r.batch.report;
    console.log(
      `real portfolio: ${counts.instruments} instruments, ${counts.trades} trades, ${holdings.filter((h) => h.ok).length}/${holdings.length} holdings match, ${totals.filter((t) => t.ok).length}/${totals.length} totals match, ${r.errors.length} errors`,
    );
    expect(r.errors.length).toBe(0);
    expect(holdings.every((h) => h.ok)).toBe(true);
    expect(totals.every((t) => t.ok)).toBe(true);
  });
});
