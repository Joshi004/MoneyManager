import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { ImportConfigSchema, buildImportBatch, type ImportBatch } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { checkTarget, compareReadBack, type TargetState } from './checks';
import { readCashRows, readExpenseRows } from './read-xlsx';
import { runImport } from './run';
import { batchCounts, batchSql } from './sql';

// Synthetic fixtures only (fixtures/make-fixtures.ts); the real files are tested in
// real-files.test.ts, which prints counts only.
const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const configPath = join(fixtures, 'import-config.json');
const config = ImportConfigSchema.parse(JSON.parse(readFileSync(configPath, 'utf8')));
const accountColumns = config.cashSheet.accounts.map((a) => a.column);
const tmp = () => mkdtempSync(join(tmpdir(), 'mm-import-'));

async function fixtureBatch(): Promise<ImportBatch> {
  const { createHash } = await import('node:crypto');
  return buildImportBatch(
    await readCashRows(join(fixtures, 'cash-sheet.xlsx'), 'Net Asset', accountColumns),
    await readExpenseRows(join(fixtures, 'expenses.xlsx')),
    config,
    (k) => new Uint8Array(createHash('sha256').update(k).digest()),
  );
}

/** An empty database with every migration applied. */
function migratedDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  const migrations = join(fixtures, '..', '..', '..', 'apps', 'api', 'migrations');
  for (const file of readdirSync(migrations)
    .filter((f) => f.endsWith('.sql'))
    .sort())
    db.exec(readFileSync(join(migrations, file), 'utf8'));
  db.exec('PRAGMA foreign_keys = OFF');
  return db;
}

describe('reader', () => {
  it('reads the cash sheet: dates, cached values, formulas and comments', async () => {
    const rows = await readCashRows(join(fixtures, 'cash-sheet.xlsx'), 'Net Asset', accountColumns);
    expect(rows.map((r) => r.date)).toEqual([
      '2019-01-01',
      '2019-02-02',
      '2019-03-01',
      '2019-05-03',
      '2019-06-01',
      '2019-07-02',
    ]);
    expect(rows[1]!.balances['Bank B']).toEqual({ value: '57500', formula: '60000-2500' });
    expect(rows[2]!.balances.Gulf).toEqual({ value: '22500', formula: '1000*22.5' });
    expect(rows[1]!.figures.totalCash.formula).toBe('SUM(B3:F3)');
    expect(rows[1]!.figures.passiveIncome.formula).toBe('(O3-O2-K3)');
    expect(rows[1]!.comments).toBe('First month');
  });

  it('reads the expense export with local dates and decimal text', async () => {
    const rows = await readExpenseRows(join(fixtures, 'expenses.xlsx'));
    expect(rows).toHaveLength(12);
    expect(rows[1]).toMatchObject({
      date: '2019-02-05',
      account: 'Main',
      category: '🍔Food',
      note: 'Swiggy dinner',
      inr: '650',
      type: 'Exp.',
      currency: 'INR',
    });
    expect(rows[9]).toMatchObject({ inr: '1137.5', amount: '50', currency: 'AED' });
  });

  it('fails clearly when a column is missing', async () => {
    await expect(
      readCashRows(join(fixtures, 'cash-sheet.xlsx'), 'Net Asset', ['No such bank']),
    ).rejects.toThrow('Cash sheet: no "No such bank" column in the header row.');
    await expect(readCashRows(join(fixtures, 'expenses.xlsx'), 'Net Asset', [])).rejects.toThrow(
      'Cash sheet: no "Net Asset" tab.',
    );
  });
});

describe('the fixture batch', () => {
  it('verifies: every month matches, with the irregular rows handled', async () => {
    const b = await fixtureBatch();
    expect(b.report.errors).toEqual([]);
    expect(b.report.ok).toBe(true);
    expect(b.report.combined).toEqual([
      { month: '2019-03', into: '2019-04' },
      { month: '2019-05', into: '2019-06' },
    ]);
    expect(b.report.summary.skipped).toEqual({
      balanceCorrections: 1,
      zero: 0,
      before: 0,
      after: 1,
    });
    expect(b.labels.map((l) => l.name)).toEqual(['Island trip']);
    expect(b.monthRates.map((r) => r.month)).toEqual(['2019-02', '2019-04', '2019-06']);
  });
});

describe('SQL', () => {
  it('upserts every row, soft-deletes the rest of earlier batches, then records the batch', async () => {
    const b = await fixtureBatch();
    const sql = batchSql(b, {
      batchId: 'batch-1',
      now: '2026-12-18T00:00:00.000Z',
      startedAt: '2026-12-18T00:00:00.000Z',
      sourceHashes: { 'a.xlsx': 'abc' },
    });
    const lines = sql.trim().split('\n');
    const total = Object.values(batchCounts(b)).reduce((s, n) => s + n, 0);
    expect(
      lines.filter((l) => l.startsWith('INSERT INTO') && l.includes('ON CONFLICT')),
    ).toHaveLength(total);
    expect(sql).toContain('INSERT INTO account_snapshots');
    expect(sql).toContain('ON CONFLICT(month, account_id) DO UPDATE SET');
    expect(sql).toContain('ON CONFLICT(transaction_id, label_id) DO UPDATE SET');
    expect(lines.filter((l) => l.startsWith('UPDATE '))).toHaveLength(8);
    expect(lines.at(-1)).toMatch(/^INSERT INTO import_batches .*'batch-1', 'history'/);
    expect(sql).not.toMatch(/BEGIN|COMMIT/); // D1 refuses explicit transactions in --file
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThan(100_000); // D1's statement limit
  });

  it('a re-run keeps an account’s corrected starting balance (SPEC §6.5, v0.59)', async () => {
    const b = await fixtureBatch();
    const sql = batchSql(b, { batchId: 'x', now: 'n', startedAt: 's', sourceHashes: {} });
    const updates = (table: string) =>
      sql
        .split('\n')
        .filter((l) => l.startsWith(`INSERT INTO ${table} `))
        .map((l) => l.split(' DO UPDATE SET ')[1]!);
    expect(updates('accounts').length).toBeGreaterThan(0);
    for (const u of updates('accounts')) expect(u).not.toContain('opening_balance');
    expect(updates('account_snapshots')[0]).toContain('balance = excluded.balance');
    expect(sql).not.toContain('corrected_balance');
  });

  it('run twice on a real database, a corrected start survives and the sheet’s figures stay', async () => {
    const db = migratedDb();
    const b = await fixtureBatch();
    const run = (batchId: string) =>
      db.exec(batchSql(b, { batchId, now: batchId, startedAt: 'n', sourceHashes: {} }));
    const last = b.snapshots.at(-1)!;
    const stored = () => ({
      start: db
        .prepare('SELECT opening_balance AS opening FROM accounts WHERE id = ?')
        .get(last.accountId),
      sheet: db
        .prepare(
          'SELECT balance, corrected_balance AS corrected, deleted_at AS gone FROM account_snapshots WHERE month = ? AND account_id = ?',
        )
        .get(last.month, last.accountId),
    });
    run('first');
    expect(stored()).toEqual({
      start: { opening: 0 },
      sheet: { balance: last.balance, corrected: null, gone: null },
    });
    db.exec(`UPDATE accounts SET opening_balance = 77700 WHERE id = '${last.accountId}'`);
    db.exec(
      `UPDATE account_snapshots SET corrected_balance = 12300 WHERE month = '${last.month}' AND account_id = '${last.accountId}'`,
    );
    run('second');
    expect(stored()).toEqual({
      start: { opening: 77700 },
      sheet: { balance: last.balance, corrected: 12300, gone: null },
    });
  });

  it('a payment that doesn’t come back takes its owed part with it (SPEC §6.2)', async () => {
    const db = migratedDb();
    const b = await fixtureBatch();
    const run = (batchId: string, batch = b) =>
      db.exec(batchSql(batch, { batchId, now: batchId, startedAt: 'n', sourceHashes: {} }));
    run('first');
    const [kept, dropped] = b.transactions;
    for (const t of [kept!, dropped!]) {
      db.exec(
        `INSERT INTO transactions (id, date, type, account_id, amount, currency, part_of_id, created_at, updated_at)` +
          ` VALUES ('part-${t.id}', '${t.date}', 'refund', '${t.accountId}', 1, 'INR', '${t.id}', 'n', 'n')`,
      );
    }
    run('second', { ...b, transactions: b.transactions.filter((t) => t !== dropped) });
    const gone = (id: string) =>
      db.prepare('SELECT deleted_at AS gone FROM transactions WHERE id = ?').get(id);
    expect(gone(`part-${kept!.id}`)).toEqual({ gone: null });
    expect(gone(dropped!.id)).toEqual({ gone: 'second' });
    expect(gone(`part-${dropped!.id}`)).toEqual({ gone: 'second' });
  });

  it('escapes quotes in text', async () => {
    const b = await fixtureBatch();
    b.closes[0]!.notes = "Owner's note";
    const sql = batchSql(b, { batchId: 'x', now: 'n', startedAt: 's', sourceHashes: {} });
    expect(sql).toContain("'Owner''s note'");
  });
});

describe('target checks', () => {
  const state = (over: Partial<TargetState> = {}): TargetState => ({
    closes: [],
    ownLabels: [],
    ownAccounts: [],
    manualTransactions: 0,
    ...over,
  });

  it('refuses live months, unlocked imported months, removed months and clashing labels', async () => {
    const b = await fixtureBatch();
    const r = checkTarget(
      b,
      state({
        closes: [
          { month: '2019-02', status: 'locked', import_batch_id: null },
          { month: '2019-04', status: 'open', import_batch_id: 'old' },
          { month: '2018-11', status: 'locked', import_batch_id: 'old' },
          { month: '2026-11', status: 'locked', import_batch_id: null },
        ],
        ownLabels: ['island TRIP'],
        ownAccounts: ['Fixture Bank A'],
        manualTransactions: 3,
      }),
    );
    expect(r.errors).toEqual([
      "2019-02 has a close of its own (not from an import): the import won't replace it.",
      '2019-04 is an imported month that is unlocked: lock it first (a re-run would overwrite its edits).',
      "2018-11 was imported before but isn't in this import: check the cash sheet and lastMonth.",
      'A label named "Island trip" already exists: rename or delete it first.',
    ]);
    expect(r.warnings).toEqual([
      'An account named "Fixture Bank A" already exists; the import adds its own.',
      "3 transaction(s) entered by hand are dated in the imported months; they're kept.",
    ]);
    expect(checkTarget(b, state()).errors).toEqual([]);
  });

  it('compares the read-back with the batch', async () => {
    const b = await fixtureBatch();
    const counts = batchCounts(b);
    const byMonth = new Map<string, { total: number; n: number }>();
    for (const t of b.transactions) {
      const m = t.date.slice(0, 7);
      const v = byMonth.get(m) ?? { total: 0, n: 0 };
      byMonth.set(m, {
        total: v.total + (t.type === 'expense' ? t.baseAmount : -t.baseAmount),
        n: v.n + 1,
      });
    }
    const sums = [...byMonth].map(([month, v]) => ({ month, ...v }));
    expect(compareReadBack(b, counts, sums)).toEqual([]);
    expect(compareReadBack(b, { ...counts, labels: 0 }, sums.slice(1))).toEqual([
      'labels: 0 rows in the database, 1 in the batch.',
      `${sums[0]!.month}: the database's transactions don't match the batch.`,
    ]);
  });
});

describe('dry run', () => {
  it('writes the report and SQL, prints counts only, and touches no database', async () => {
    const out = tmp();
    const lines: string[] = [];
    const r = await runImport({
      configPath,
      dryRun: true,
      target: { remote: false, persistTo: join(out, 'never-created') },
      outDir: out,
      log: (l) => lines.push(l),
    });
    expect(r.ok).toBe(true);
    expect(existsSync(join(out, 'report.md'))).toBe(true);
    expect(existsSync(join(out, 'import.sql'))).toBe(true);
    expect(existsSync(join(out, 'never-created'))).toBe(false);
    expect(lines.join('\n')).not.toMatch(/₹|\d,\d{3}|Island|Fixture/);
  });
});
