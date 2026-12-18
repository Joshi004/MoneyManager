/**
 * The full verification on the owner's real files (5.8.5). Local only: skipped when
 * `data/import/import-config.json` is absent (R10). It prints pass/fail counts, never amounts,
 * names or months; details go to the report in `data/import/out/`.
 */
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runImport } from './run';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const configPath = join(root, 'data', 'import', 'import-config.json');

describe.skipIf(!existsSync(configPath))('the real history files (local only)', () => {
  it('verify with no mismatch', async () => {
    const lines: string[] = [];
    const r = await runImport({
      configPath,
      dryRun: true,
      target: { remote: false },
      // A throwaway folder: this test leaves data/import/out alone.
      outDir: mkdtempSync(join(tmpdir(), 'mm-real-')),
      log: (l) => lines.push(l),
    });
    const s = r.batch.report.summary;
    console.log(
      `real files: ${s.months} months, ${s.mismatches} mismatches, ${r.errors.length} errors, ${s.expenses + s.refunds} expense rows`,
    );
    expect(r.errors.length).toBe(0);
    expect(s.mismatches).toBe(0);
  });
});
