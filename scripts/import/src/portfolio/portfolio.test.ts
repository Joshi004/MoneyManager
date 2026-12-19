import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PortfolioConfigSchema,
  buildPortfolioBatch,
  totalFormulaRows,
  type PortfolioBatch,
  type PortfolioConfigInput,
} from '@mm/core';
import { describe, expect, it } from 'vitest';
import { apiDir, d1ApplyFile, d1Query, type Target } from '../d1';
import {
  checkPortfolioTarget,
  comparePortfolioReadBack,
  type PortfolioTargetState,
} from './checks';
import { readPortfolioSheet } from './read';
import { runPortfolioImport } from './run';
import { portfolioCounts, portfolioSql } from './sql';

// Synthetic fixture only (fixtures/make-portfolio-fixture.ts); the real workbook is checked in
// real-files.test.ts, which prints counts only.
const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures');
const configPath = join(fixtures, 'portfolio-config.json');
const configInput = JSON.parse(readFileSync(configPath, 'utf8')) as PortfolioConfigInput;
const sha256 = (k: string) => new Uint8Array(createHash('sha256').update(k).digest());
const tmp = () => mkdtempSync(join(tmpdir(), 'mm-portfolio-'));

async function batchWith(over: Partial<PortfolioConfigInput> = {}): Promise<PortfolioBatch> {
  const config = PortfolioConfigSchema.parse({ ...configInput, ...over });
  return buildPortfolioBatch(
    await readPortfolioSheet(join(fixtures, 'portfolio.xlsx')),
    config,
    sha256,
  );
}

const byName = (b: PortfolioBatch, name: string) => {
  const i = b.instruments.find((x) => x.name === name)!;
  const folios = b.folios.filter((f) => f.instrumentId === i.id);
  return { i, folios, trades: b.trades.filter((t) => folios.some((f) => f.id === t.folioId)) };
};

describe('reader', () => {
  it('reads both Summary blocks, their total rows and the per-stock lots', async () => {
    const s = await readPortfolioSheet(join(fixtures, 'portfolio.xlsx'));
    expect(s.stocks.map((r) => [r.row, r.symbol, r.tab])).toEqual([
      [2, 'NSE:ALPHA', 'Eq_Alpha'],
      [3, 'NSE:BETA', 'eq_beta'],
      [4, 'NSE:GAMMA', 'Eq_Gamma'],
      [5, 'NSE:BETAHOTEL', 'Eq_BetaHotel'],
    ]);
    expect(s.stocks[0]!.price).toEqual({
      value: '130',
      formula: 'IFERROR(GOOGLEFINANCE(A2,"price"),130)',
    });
    expect(s.stockTotal).toMatchObject({
      row: 6,
      current: { value: '6600', formula: 'sum(G2:G5)' },
    });
    expect(s.funds.map((r) => [r.row, r.symbol])).toEqual([
      [10, 'FUND_ONE_X'],
      [11, 'FUND_TWO_Y'],
      [12, 'FUND_TWO_Y'],
    ]);
    expect(s.fundTotal).toMatchObject({ row: 13, current: { formula: 'sum(G10:G11)' } });
    // Only the held stocks' tabs, matched case-insensitively; moved-aside lots aren't read.
    expect(Object.keys(s.lots).sort()).toEqual(['eq_alpha', 'eq_beta', 'eq_betahotel', 'eq_gamma']);
    expect(s.lots.eq_alpha!.map((l) => [l.date, l.action, l.quantity.value])).toEqual([
      ['2020-02-03', 'Buy', '10'],
      ['2020-06-01', 'Buy', '5'],
      ['2020-09-01', 'Sell', '-3'],
    ]);
    expect(s.warnings).toEqual([
      'Tab "Eq_Gamma": the header above the dates isn\'t "Date" (cell A1); that column was read as the dates.',
    ]);
  });

  it('fails clearly without a Summary tab', async () => {
    await expect(readPortfolioSheet(join(fixtures, 'cash-sheet.xlsx'))).rejects.toThrow(
      'Portfolio sheet: no "Summary" tab.',
    );
  });
});

describe('the fixture batch', () => {
  it('verifies every holding and both totals, listing the corrections', async () => {
    const b = await batchWith();
    expect(b.report.errors).toEqual([]);
    expect(b.report.ok).toBe(true);
    expect(b.report.counts).toEqual({ instruments: 6, folios: 7, trades: 14, prices: 6 });
    expect(b.report.holdings.every((h) => h.ok)).toBe(true);
    expect(b.report.corrections).toEqual([
      'Eq_Gamma row 3: a Buy at price 0 (8 shares on 2020-05-05) is read as a bonus allotment: more shares, same cost.',
      "Demerger NSE:BETA → NSE:BETAHOTEL (record date 2020-01-10): 20.00% of the parent's cost moves to the child, replacing the sheet's placeholder cost.",
      "The sheet's mutual-fund total (row 13, sum(G10:G11)) leaves out row(s) 12: the app counts every row.",
    ]);
    expect(b.report.ignoredTabs).toEqual(['Eq_Closed', 'Notes']);
    const [equity, mf] = b.report.totals;
    // Equity: the child's placeholder cost (₹3) disappears; the moved cost stays in equity.
    expect(equity).toMatchObject({
      sheetRows: { invested: 5_843_00, current: 6_600_00 },
      app: { invested: 5_840_00, current: 6_600_00 },
      correctionInvested: -3_00,
      ok: true,
    });
    expect(mf).toMatchObject({
      sheetTotal: { invested: 2_535_13, current: 3_162_75 },
      sheetRows: { invested: 2_865_13, current: 3_522_75 },
      app: { invested: 2_865_13, current: 3_522_75 },
      rowsOutsideTotal: [12],
      ok: true,
    });
  });

  it('builds the trades: buys and sells, a reset lot, a bonus and the demerger', async () => {
    const b = await batchWith();
    const alpha = byName(b, 'Alpha Mills');
    expect(alpha.i).toMatchObject({ type: 'equity', symbol: 'ALPHA', sector: 'Metals' });
    expect(alpha.folios).toMatchObject([{ platform: 'Broker', status: 'active' }]);
    expect(alpha.trades.map((t) => [t.kind, t.quantity, t.price, t.amount])).toEqual([
      ['buy', 10_000, 1_000_000, 1_000_00],
      ['buy', 5_000, 1_200_000, 600_00],
      ['sell', 3_000, 1_500_000, 450_00],
    ]);
    const gamma = byName(b, 'Gamma Foods');
    expect(gamma.trades.map((t) => [t.kind, t.adjustmentKind, t.quantity, t.amount])).toEqual([
      ['opening', null, 8_000, 2_000_00],
      ['adjustment', 'bonus', 8_000, 0],
      ['buy', null, 4_000, 560_00],
    ]);
    // 20% of the ₹1,600 held before the record date moves to the child.
    const beta = byName(b, 'Beta Group');
    const hotel = byName(b, 'Beta Hotels');
    expect(beta.trades.at(-1)).toMatchObject({
      kind: 'adjustment',
      adjustmentKind: 'demerger',
      date: '2020-01-10',
      quantity: 0,
      amount: -320_00,
    });
    expect(hotel.trades).toMatchObject([
      { kind: 'adjustment', adjustmentKind: 'demerger', quantity: 3_000, amount: 320_00 },
    ]);
  });

  it('opens each fund row in its folio, one instrument per scheme, priced from the sheet', async () => {
    const b = await batchWith();
    const two = byName(b, 'Fund Two');
    expect(two.i).toMatchObject({
      type: 'mf',
      amfiCode: '100002',
      symbol: null,
      sector: 'Small Cap',
    });
    expect(two.folios.map((f) => [f.platform, f.status])).toEqual([
      ['Old app', 'inactive'],
      ['Platform A', 'active'],
    ]);
    expect(two.trades.map((t) => [t.kind, t.date, t.quantity, t.price, t.amount])).toEqual([
      ['opening', '2020-12-31', 50_000, 100_000, 500_00],
      ['opening', '2020-12-31', 30_000, 110_000, 330_00],
    ]);
    expect(b.prices.find((p) => p.instrumentId === two.i.id)).toMatchObject({
      date: '2020-12-31',
      price: 120_000,
    });
    // Units × NAV rounds half away from zero: 100.5 × 20.25 = 2035.125 → 2035.13.
    expect(byName(b, 'Fund One').trades[0]!.amount).toBe(2_035_13);
  });

  it('gives every row the same id on every run', async () => {
    const [a, b] = [await batchWith(), await batchWith()];
    expect(b.trades.map((t) => t.id)).toEqual(a.trades.map((t) => t.id));
    expect(b.instruments.map((t) => t.id)).toEqual(a.instruments.map((t) => t.id));
    expect(new Set(a.trades.map((t) => t.id)).size).toBe(a.trades.length);
  });

  it('refuses a sheet the config does not fully describe', async () => {
    const { 'NSE:GAMMA': _gamma, ...stocks } = configInput.stocks;
    const b = await batchWith({
      stocks,
      funds: [{ ...configInput.funds![0]!, symbol: 'SOMETHING_ELSE' }],
    });
    expect(b.report.ok).toBe(false);
    expect(b.report.errors).toEqual(
      expect.arrayContaining([
        'Summary row 4 (NSE:GAMMA): no entry in the config\'s "stocks" (name and sector).',
        'Summary row 10 (Fund One): the sheet has "FUND_ONE_X" there, the config "SOMETHING_ELSE".',
        "Summary row 11 (FUND_TWO_Y): a fund row the config doesn't map.",
        "Summary row 12 (FUND_TWO_Y): a fund row the config doesn't map.",
      ]),
    );
  });

  it('reads total formulas', () => {
    expect(totalFormulaRows('sum(G31:G33)')).toEqual({ from: 31, to: 33 });
    expect(totalFormulaRows('=SUM($E$1:$E$25)')).toEqual({ from: 1, to: 25 });
    expect(totalFormulaRows('G36-E36')).toBeNull();
    expect(totalFormulaRows(null)).toBeNull();
  });
});

describe('SQL and checks', () => {
  it('upserts every row, soft-deletes rows of earlier batches and records the batch', async () => {
    const b = await batchWith();
    const sql = portfolioSql(b, {
      batchId: 'batch-1',
      now: '2026-01-01T00:00:00.000Z',
      startedAt: '2026-01-01T00:00:00.000Z',
      sourceHashes: { 'portfolio.xlsx': 'abc' },
    });
    const lines = sql.trim().split('\n');
    expect(lines.filter((l) => l.startsWith('INSERT INTO trades')).length).toBe(14);
    expect(lines.filter((l) => l.startsWith('INSERT INTO prices'))[0]).toContain(
      'ON CONFLICT(instrument_id) WHERE deleted_at IS NULL DO UPDATE',
    );
    expect(lines.filter((l) => l.startsWith('UPDATE ')).map((l) => l.split(' ')[1])).toEqual([
      'prices',
      'trades',
      'folios',
      'instruments',
    ]);
    expect(lines.at(-1)).toMatch(/^INSERT INTO import_batches .*'portfolio'/);
  });

  it('refuses a database without the tables or with clashing instruments', async () => {
    const b = await batchWith();
    const state = (over: Partial<PortfolioTargetState> = {}): PortfolioTargetState => ({
      tables: 4,
      ownInstruments: [],
      ownTrades: 0,
      ...over,
    });
    expect(checkPortfolioTarget(b, state({ tables: 0 })).errors).toEqual([
      'The database has no investment tables: apply migration 0005 first (pnpm db:migrate:local).',
    ]);
    const r = checkPortfolioTarget(
      b,
      state({
        ownInstruments: [
          { type: 'equity', symbol: 'ALPHA', amfi_code: null },
          { type: 'mf', symbol: null, amfi_code: '100002' },
          { type: 'equity', symbol: 'OTHER', amfi_code: null },
        ],
        ownTrades: 2,
      }),
    );
    expect(r.errors).toEqual([
      'ALPHA was added in the app already: archive or delete it first.',
      'AMFI scheme 100002 was added in the app already: delete it first.',
    ]);
    expect(r.warnings).toEqual(['2 trade(s) recorded in the app are kept as they are.']);
  });

  it('compares the read-back with the batch', async () => {
    const b = await batchWith();
    const perFolio = b.folios.map((f) => {
      const ts = b.trades.filter((t) => t.folioId === f.id);
      return {
        folio_id: f.id,
        quantity: ts.reduce((n, t) => n + (t.quantity ?? 0), 0),
        amount: ts.reduce((n, t) => n + t.amount, 0),
        n: ts.length,
      };
    });
    expect(comparePortfolioReadBack(b, portfolioCounts(b), perFolio)).toEqual([]);
    expect(
      comparePortfolioReadBack(b, { ...portfolioCounts(b), prices: 0 }, perFolio.slice(1)),
    ).toEqual([
      'prices: 0 rows in the database, 6 in the batch.',
      "Alpha Mills (Broker): the database's trades don't match the batch.",
    ]);
  });
});

describe('runPortfolioImport', () => {
  it('dry run: writes the report and SQL, prints counts only, touches no database', async () => {
    const out = tmp();
    const lines: string[] = [];
    const r = await runPortfolioImport({
      configPath,
      dryRun: true,
      target: { remote: false, persistTo: join(out, 'never-created') },
      outDir: out,
      log: (l) => lines.push(l),
    });
    expect(r.ok).toBe(true);
    expect(existsSync(join(out, 'portfolio-report.md'))).toBe(true);
    expect(existsSync(join(out, 'portfolio-import.sql'))).toBe(true);
    expect(existsSync(join(out, 'never-created'))).toBe(false);
    expect(lines.join('\n')).not.toMatch(/₹|Alpha|Beta|Gamma|Fund/);
    expect(readFileSync(join(out, 'portfolio-report.md'), 'utf8')).toContain(
      '✅ every holding and total matches the sheet',
    );
  });

  it('applies to a fresh local database, reads back, and re-runs without duplicates', async () => {
    const dir = tmp();
    const target: Target = { remote: false, persistTo: join(dir, 'db') };
    const migrated = spawnSync(
      'pnpm',
      [
        'exec',
        'wrangler',
        'd1',
        'migrations',
        'apply',
        'DB',
        '--local',
        '--persist-to',
        target.persistTo!,
      ],
      { cwd: apiDir, encoding: 'utf8', env: { ...process.env, CI: '1' }, timeout: 120_000 },
    );
    expect(migrated.status, migrated.stderr).toBe(0);

    const run = () =>
      runPortfolioImport({ configPath, dryRun: false, target, outDir: dir, log: () => {} });
    const first = await run();
    expect(first.errors).toEqual([]);
    expect(first.ok).toBe(true);

    // A re-run upserts the same ids: no duplicates (all rows counted, deleted ones too), and
    // every row now belongs to the second batch.
    const second = await run();
    expect(second.errors).toEqual([]);
    const count = (sql: string) => d1Query<{ n: number }>(target, sql)[0]!.n;
    expect(count('SELECT COUNT(*) AS n FROM trades')).toBe(14);
    expect(count('SELECT COUNT(*) AS n FROM instruments')).toBe(6);
    expect(count('SELECT COUNT(*) AS n FROM folios')).toBe(7);
    expect(count('SELECT COUNT(*) AS n FROM prices')).toBe(6);
    expect(count("SELECT COUNT(*) AS n FROM import_batches WHERE kind = 'portfolio'")).toBe(2);
    expect(count('SELECT COUNT(DISTINCT import_batch_id) AS n FROM trades')).toBe(1);

    // A config that no longer describes a stock still in the sheet is refused, not applied.
    const smaller = join(dir, 'smaller.json');
    const { 'NSE:ALPHA': _alpha, ...rest } = configInput.stocks;
    writeFileSync(
      smaller,
      JSON.stringify({ ...configInput, stocks: rest, file: join(fixtures, 'portfolio.xlsx') }),
    );
    const third = await runPortfolioImport({
      configPath: smaller,
      dryRun: false,
      target,
      outDir: dir,
      log: () => {},
    });
    expect(third.ok).toBe(false);
    expect(third.errors[0]).toMatch(/NSE:ALPHA/);
    expect(count('SELECT COUNT(*) AS n FROM trades WHERE deleted_at IS NULL')).toBe(14);

    // A later batch without a holding (sold and removed from the sheet): the earlier batch's
    // rows for it are soft-deleted, never removed (R15).
    const b = second.batch;
    const gone = b.instruments.find((i) => i.name === 'Alpha Mills')!.id;
    const goneFolios = new Set(b.folios.filter((f) => f.instrumentId === gone).map((f) => f.id));
    const trimmed: PortfolioBatch = {
      ...b,
      instruments: b.instruments.filter((i) => i.id !== gone),
      folios: b.folios.filter((f) => !goneFolios.has(f.id)),
      trades: b.trades.filter((t) => !goneFolios.has(t.folioId)),
      prices: b.prices.filter((p) => p.instrumentId !== gone),
    };
    const sqlFile = join(dir, 'trimmed.sql');
    writeFileSync(
      sqlFile,
      portfolioSql(trimmed, {
        batchId: '01900000-0000-7000-8000-000000000003',
        now: '2026-01-02T00:00:00.000Z',
        startedAt: '2026-01-02T00:00:00.000Z',
        sourceHashes: {},
      }),
    );
    d1ApplyFile(target, sqlFile);
    expect(count('SELECT COUNT(*) AS n FROM trades WHERE deleted_at IS NULL')).toBe(11);
    expect(count('SELECT COUNT(*) AS n FROM trades')).toBe(14);
    expect(
      count(
        `SELECT COUNT(*) AS n FROM instruments WHERE id = '${gone}' AND deleted_at IS NOT NULL`,
      ),
    ).toBe(1);
  }, 180_000);
});
