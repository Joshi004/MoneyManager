import {
  EXPORT_TABLES,
  addMonths,
  backupSql,
  bridgeFromHeadlines,
  currentMonth,
  type ExportPage,
  type ExportedTable,
  type ImportedMonthView,
  type MonthListItem,
  type SpendingResponse,
  type ReportResponse,
} from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, categoryId, createAccount, createTxn, stubRates } from './helpers';

// Synthetic data only (R10). Imported months are inserted the way the history import writes
// them (as in imported-months.test.ts): 2019-03 was skipped and is combined into 2019-04.
type Err = { error?: { code: string; message: string } };
type Report = ReportResponse & Err;

const CURRENT = currentMonth();
const LAST = addMonths(CURRENT, -1);
const PREV = addMonths(CURRENT, -2);

const report = async (query: string) => (await api<Report>('GET', `/reports?${query}`)).body;

beforeEach(async () => {
  for (const table of [
    'statement_lines',
    'statement_imports',
    'transaction_labels',
    'labels',
    'transactions',
    'account_snapshots',
    'month_rates',
    'report_rates',
    'month_closes',
    'accounts',
    'fx_rates',
  ]) {
    await env.DB.prepare(`DELETE FROM ${table}`).run();
  }
});

async function insert(table: string, row: Record<string, unknown>) {
  const cols = Object.keys(row);
  await env.DB.prepare(
    `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
  )
    .bind(...Object.values(row))
    .run();
}

const NOW = '2026-12-18T00:00:00.000Z';

async function importedClose(month: string, over: Record<string, unknown> = {}) {
  await insert('month_closes', {
    id: `close-${month}`,
    month,
    status: 'locked',
    kind: 'snapshot_only',
    total_cash: 100_000_00,
    income: 51_000_00,
    counted_expense: 3_000_00,
    net_invested: 10_000_00,
    fx_effect: 0,
    unaccounted_spend: 500_00,
    legacy_total_cash: 100_000_00,
    total_reduction: 13_500_00,
    deficit: -500_00,
    asset_value: 200_000_00,
    fixed_income: 50_000_00,
    other_income: 1_000_00,
    invested: 10_000_00,
    extracted: 1_000_00,
    sheet_counted_expense: 2_000_00,
    market_gain: 2_500_00,
    combined_into: null,
    notes: 'From the sheet',
    locked_at: NOW,
    unlock_log_json: '[]',
    import_batch_id: 'batch-1',
    created_at: NOW,
    updated_at: NOW,
    ...over,
  });
}

const spend = (accountId: string, date: string, amount: number, name: string, extra = {}) =>
  createTxn({ type: 'expense', accountId, amount, categoryId: categoryId(name), date, ...extra });

/** Imported history: a hidden ledger and a bank, March combined into April. */
async function importedScenario() {
  const bank = await createAccount({ name: 'Bank', openingBalance: 0, openingDate: '2019-01-01' });
  const ledger = await createAccount({
    name: 'Imported expenses',
    type: 'other',
    openingBalance: 0,
    openingDate: '2019-01-01',
  });
  await env.DB.prepare('UPDATE accounts SET hide_balance = 1 WHERE id = ?').bind(ledger.id).run();
  await spend(ledger.id, '2019-03-20', 700_00, 'Food');
  await spend(ledger.id, '2019-04-05', 1_300_00, 'Food');
  await spend(bank.id, '2019-04-30', 1_000_00, 'Gifts & donations');
  await insert('account_snapshots', {
    id: 's-2019-04',
    month: '2019-04',
    account_id: bank.id,
    balance: 1_000_000_00,
    source: 'import',
    created_at: NOW,
    updated_at: NOW,
  });
  await importedClose('2019-03', {
    total_cash: null,
    income: null,
    counted_expense: null,
    net_invested: null,
    unaccounted_spend: null,
    asset_value: null,
    combined_into: '2019-04',
    notes: null,
  });
  await importedClose('2019-04');
  return { bank, ledger };
}

describe('GET /api/reports: imported months', () => {
  it('the sheet’s figures; a combined month folded into the next; = the month page', async () => {
    await importedScenario();
    const r = await report('from=2019-03&to=2019-04');
    const [mar, apr] = r.months;
    expect(mar).toMatchObject({ month: '2019-03', kind: 'imported', combinedInto: '2019-04' });
    expect(mar!.spending).toBeNull();
    expect(apr).toMatchObject({
      kind: 'imported',
      status: 'locked',
      combinedFrom: ['2019-03'],
      income: 51_000_00,
      spending: 3_000_00,
      unaccountedRecorded: 0,
      unaccountedUnexplained: 500_00,
      savings: 47_500_00,
      savingsRateBp: 9314,
      netInvested: 10_000_00,
      totalCash: 100_000_00,
      cashAssetEq: 300_000_00,
      notes: 'From the sheet',
    });
    const page = (await api<{ imported: ImportedMonthView }>('GET', '/months/2019-04')).body;
    expect(apr!.spending).toBe(page.imported.spending);
    expect(apr!.unaccountedUnexplained).toBe(page.imported.figures!.unaccountedSpend);
    expect(r.categories.map((c) => [c.name, c.amount])).toEqual([
      ['Food', 2_000_00],
      ['Gifts & donations', 1_000_00],
    ]);
    // A period starting in April still counts March's spending in April.
    expect((await report('from=2019-04&to=2019-04')).months[0]!.spending).toBe(3_000_00);
  });

  it('unlocked, it keeps its figures; an added expense moves Unaccounted, not savings', async () => {
    const { bank } = await importedScenario();
    const unlock = await api('POST', '/months/2019-04/unlock', { reason: 'Add a missed bill' });
    expect(unlock.status).toBe(200);
    await spend(bank.id, '2019-04-15', 400_00, 'Food');
    const apr = (await report('from=2019-04&to=2019-04')).months[0]!;
    expect(apr).toMatchObject({
      status: 'open',
      spending: 3_400_00,
      unaccountedUnexplained: 100_00,
      savings: 47_500_00,
    });
    expect(apr.savingsRateBp).toBe(9314);
    const page = (await api<{ imported: ImportedMonthView }>('GET', '/months/2019-04')).body;
    expect(page.imported.figures!.unaccountedSpend).toBe(100_00);
  });

  it('All time starts at the first month with data', async () => {
    await importedScenario();
    const r = await report('');
    expect(r.from).toBe('2019-03');
    expect(r.to).toBe(CURRENT);
  });
});

describe('GET /api/reports: live months', () => {
  it('income and spending = GET /api/summary; a locked month = its stored tally', async () => {
    const hdfc = await createAccount({ openingDate: `${PREV}-01` });
    const card = await createAccount({
      name: 'Card',
      type: 'credit_card',
      openingBalance: 0,
      openingDate: `${PREV}-01`,
    });
    await createTxn({
      type: 'income',
      accountId: hdfc.id,
      amount: 50_000_00,
      categoryId: categoryId('Salary'),
      date: `${LAST}-01`,
    });
    await spend(hdfc.id, `${LAST}-10`, 2_000_00, 'Food');
    await spend(card.id, `${LAST}-11`, 1_000_00, 'Restaurants');
    await createTxn({
      type: 'refund',
      accountId: card.id,
      amount: 200_00,
      categoryId: categoryId('Food'),
      date: `${LAST}-12`,
    });
    await spend(hdfc.id, `${CURRENT}-01`, 300_00, 'Rent');
    // Lock LAST with ₹500 nobody explained.
    await api('PUT', `/months/${LAST}/snapshots`, {
      balances: [
        { accountId: hdfc.id, balance: 147_500_00 },
        { accountId: card.id, balance: -800_00 },
      ],
    });
    expect((await api('POST', `/months/${LAST}/lock`, {})).status).toBe(200);

    const r = await report(`from=${LAST}&to=${CURRENT}`);
    // Each month's spending equals Home's (GET /api/spending); income as recorded.
    for (const m of r.months) {
      const s = (await api<SpendingResponse>('GET', `/spending?month=${m.month}`)).body;
      expect(m.spending).toBe(s.total);
    }
    expect(r.months.map((m) => [m.month, m.income, m.spending])).toEqual([
      [LAST, 50_000_00, 2_800_00],
      [CURRENT, 0, 300_00],
    ]);
    const list = (await api<MonthListItem[]>('GET', '/months')).body;
    const headline = list.find((m) => m.month === LAST)!.headline!;
    const last = r.months[0]!;
    expect(last).toMatchObject({
      kind: 'live',
      status: 'locked',
      unaccountedUnexplained: headline.unaccountedSpend,
      totalCash: headline.totalCash,
      netInvested: headline.netInvested,
    });
    expect(last.unaccountedUnexplained).toBe(500_00);
    expect(last.savings).toBe(50_000_00 - 2_800_00 - 500_00);
    expect(r.months[1]).toMatchObject({ current: true, status: 'open', savings: null });
    expect(r.categories.map((c) => [c.name, c.amount])).toEqual([
      ['Food', 2_800_00],
      ['Rent', 300_00],
    ]);
  });
});

describe('GET /api/reports: net worth drivers (U13)', () => {
  /** A locked live month as the close stores it (synthetic figures). */
  const liveClose = (month: string, over: Record<string, unknown> = {}) =>
    importedClose(month, {
      kind: 'full',
      import_batch_id: null,
      notes: null,
      income: 40_000_00,
      counted_expense: 24_000_00,
      net_invested: 5_000_00,
      unaccounted_spend: 1_300_00,
      fx_effect: 300_00,
      market_gain: 2_000_00,
      ...over,
    });

  it('the stored FX effect and market gain, the bridge (= the months list’s), firstMonth', async () => {
    await liveClose('2020-01', { total_cash: 60_000_00, asset_value: 22_000_00 });
    await liveClose('2020-02', { total_cash: 70_000_00, asset_value: 30_000_00 });
    const r = await report('from=2020-02&to=2020-02');
    expect(r.firstMonth).toBe('2020-01');
    const feb = r.months[0]!;
    expect(feb).toMatchObject({ fxEffect: 300_00, marketGain: 2_000_00, cashAssetEq: 100_000_00 });
    expect(feb.bridge).toMatchObject({
      opening: 82_000_00,
      closing: 100_000_00,
      saved: 16_000_00,
      marketGain: 2_000_00,
      fxEffect: 300_00,
      unaccounted: -1_300_00,
      // 1,00,000 − 82,000 − (16,000 + 2,000 + 300 − 1,300).
      residual: 1_000_00,
    });
    const list = (await api<MonthListItem[]>('GET', '/months')).body;
    expect(feb.bridge).toEqual(bridgeFromHeadlines(list, '2020-02'));
  });

  it('an imported month: no FX effect, the sheet’s market gain, Currency not available', async () => {
    await importedScenario();
    await importedClose('2019-02', { id: 'close-2019-02' });
    const apr = (await report('from=2019-04&to=2019-04')).months[0]!;
    expect(apr).toMatchObject({ fxEffect: null, marketGain: 2_500_00 });
    // March is combined into April: April opens at February's figure.
    expect(apr.bridge).toMatchObject({ imported: true, fxEffect: null, opening: 300_000_00 });
    expect(apr.bridge!.notAvailable).toContain('currency');
  });
});

describe('GET /api/reports: filters, merchants, labels, balances', () => {
  it('filters the transaction figures, by sub-category under a category filter', async () => {
    const { bank, ledger } = await importedScenario();
    // May 2019 has no close (open); April is a locked imported month.
    await spend(bank.id, '2019-05-10', 250_00, 'Restaurants', { merchant: ' Cafe X ' });
    await spend(bank.id, '2019-05-11', 150_00, 'Restaurants', { merchant: 'cafe x' });
    await spend(bank.id, '2019-05-12', 90_00, 'Coffee & snacks', { merchant: 'Kiosk' });

    const byAccount = await report(`from=2019-04&to=2019-05&accountId=${bank.id}`);
    expect(byAccount.filtered).toBe(true);
    expect(byAccount.categories.map((c) => [c.name, c.amount])).toEqual([
      ['Gifts & donations', 1_000_00],
      ['Food', 490_00],
    ]);
    // The month figures stay household-wide.
    expect(byAccount.months.map((m) => m.spending)).toEqual([3_000_00, 490_00]);
    expect(byAccount.balance).toMatchObject({
      name: 'Bank',
      currency: 'INR',
      points: [{ month: '2019-04', balance: 1_000_000_00 }],
      // The ledger's own month-ends (v0.40): the snapshot is the sheet's figure, not the ledger's.
      ledger: [
        { month: '2019-04', balance: -1_000_00 },
        { month: '2019-05', balance: -1_490_00 },
      ],
      today: -1_490_00,
    });
    expect((await report(`from=2019-04&to=2019-05&accountId=${ledger.id}`)).balance).toBeNull();

    const food = await report(`from=2019-04&to=2019-05&categoryId=${categoryId('Food')}`);
    expect(food.categories.map((c) => [c.name, c.amount])).toEqual([
      ['Food', 2_000_00],
      ['Restaurants', 400_00],
      ['Coffee & snacks', 90_00],
    ]);
    expect(food.merchants).toEqual([
      { key: 'cafe x', name: 'Cafe X', amount: 400_00, count: 2 },
      { key: 'kiosk', name: 'Kiosk', amount: 90_00, count: 1 },
    ]);
    expect(food.noMerchant).toEqual({ amount: 2_000_00, count: 2 });
  });

  it('an account’s ledger month-ends from its opening date (v0.40, U10)', async () => {
    const opened = `${PREV}-10`;
    const bank = await createAccount({
      name: 'Trend',
      openingBalance: 5_000_00,
      openingDate: opened,
    });
    const other = await createAccount({ name: 'Other', openingBalance: 0, openingDate: opened });
    await spend(bank.id, `${PREV}-20`, 1_000_00, 'Food');
    await createTxn({
      type: 'income',
      accountId: bank.id,
      amount: 3_000_00,
      categoryId: categoryId('Salary'),
      date: `${LAST}-01`,
    });
    await createTxn({
      type: 'transfer',
      accountId: other.id,
      counterAccountId: bank.id,
      amount: 200_00,
      date: `${LAST}-15`,
    });
    // Pending rows don't count.
    await spend(bank.id, `${LAST}-16`, 9_00, 'Food', { status: 'pending' });
    await spend(bank.id, `${CURRENT}-01`, 50_00, 'Food');
    const r = await report(`from=${addMonths(CURRENT, -3)}&to=${CURRENT}&accountId=${bank.id}`);
    expect(r.balance).toMatchObject({
      points: [],
      ledger: [
        { month: PREV, balance: 4_000_00 },
        { month: LAST, balance: 7_200_00 },
        { month: CURRENT, balance: 7_150_00 },
      ],
      today: 7_150_00,
    });
    // Stats' comparison request leaves the balance out (U13).
    const without = await report(
      `from=${addMonths(CURRENT, -3)}&to=${CURRENT}&accountId=${bank.id}&withBalance=false`,
    );
    expect(without.balance).toBeNull();
    expect(without.categories).toEqual(r.categories);
  });

  it('spending by label, and the label filter', async () => {
    const { bank } = await importedScenario();
    const trip = (await api<{ id: string }>('POST', '/labels', { name: 'Trip' })).body;
    await spend(bank.id, '2019-05-20', 600_00, 'Travel', { labelIds: [trip.id] });
    const deleted = await spend(bank.id, '2019-05-21', 99_00, 'Travel', { labelIds: [trip.id] });
    await api('DELETE', `/transactions/${deleted.body.id}`);
    const r = await report('from=2019-04&to=2019-05');
    expect(r.labels).toEqual([{ labelId: trip.id, name: 'Trip', amount: 600_00 }]);
    const only = await report(`from=2019-04&to=2019-05&labelId=${trip.id}`);
    expect(only.categories.map((c) => [c.name, c.amount])).toEqual([['Travel', 600_00]]);
  });
});

describe('GET /api/reports: currency view', () => {
  it('stored month rates, missing ones fetched once and kept, the current month at the latest', async () => {
    await importedScenario();
    // April 2019 has the owner's AED rate (1 AED = 20 INR); February and January don't.
    await insert('month_rates', {
      id: 'rate-2019-04',
      month: '2019-04',
      currency: 'AED',
      closing_rate: 200_000_000_000,
      closing_source: 'owner',
      created_at: NOW,
      updated_at: NOW,
    });
    const series = [
      { date: '2019-01-31', base: 'USD', quote: 'INR', rate: 73.45 },
      { date: '2019-02-28', base: 'USD', quote: 'INR', rate: 69.7 },
      { date: '2019-03-29', base: 'USD', quote: 'INR', rate: 69.17 },
    ];
    const fetch = stubRates({
      frankfurter: series as unknown as Record<string, unknown>,
      jsdelivr: { date: new Date().toISOString().slice(0, 10), usd: { inr: 85.5, aed: 3.6725 } },
    });
    const r = await report('from=2019-01&to=2019-04&currency=AED');
    const calls = () =>
      fetch.mock.calls.filter(([u]) => String(u).includes('frankfurter.dev/v2/rates')).length;
    expect(calls()).toBe(1);
    expect(r.currency).toBe('AED');
    const apr = r.months[3]!;
    expect(apr.rate).toBe(200_000_000_000);
    expect(apr.totalCash).toBe(5_000_00);
    expect(apr.savingsRateBp).toBe(9314);
    // January: 73.45 INR per USD ÷ 3.6725 AED per USD = 20 INR per AED.
    expect(r.months[0]!.rate).toBe(200_000_000_000);
    const stored = await env.DB.prepare(
      "SELECT month, source FROM report_rates WHERE currency = 'AED' ORDER BY month",
    ).all();
    expect(stored.results).toEqual([
      { month: '2019-01', source: 'peg' },
      { month: '2019-02', source: 'peg' },
      { month: '2019-03', source: 'peg' },
    ]);
    // A second view reads the stored rates: no new request.
    await report('from=2019-01&to=2019-04&currency=AED');
    expect(calls()).toBe(1);

    const now = await report(`from=${CURRENT}&to=${CURRENT}&currency=AED`);
    expect(now.months[0]!.rate).toBe(232_811_436_351);
  });

  it('a failed fetch leaves the months without a rate listed', async () => {
    await importedScenario();
    stubRates({});
    const r = await report('from=2019-04&to=2019-04&currency=USD');
    expect(r.missingRates).toEqual(['2019-04']);
    expect(r.months[0]!.income).toBeNull();
  });
});

describe('GET /api/reports: validation', () => {
  it('rejects a reversed period, a bad month and a bad currency', async () => {
    for (const q of ['from=2019-05&to=2019-04', 'from=2019-13', 'currency=AE', 'accountId=x']) {
      const res = await api<Err>('GET', `/reports?${q}`);
      expect(res.status).toBe(400);
      expect(res.body.error?.code).toBe('VALIDATION_ERROR');
    }
  });
});

describe('GET /api/transactions: drill-down filters', () => {
  it('date range, kind and merchant', async () => {
    const bank = await createAccount({ openingDate: '2019-01-01' });
    await spend(bank.id, '2019-03-31', 100_00, 'Food', { merchant: 'Cafe X' });
    await spend(bank.id, '2019-04-01', 200_00, 'Food', { merchant: ' CAFE x ' });
    await createTxn({
      type: 'refund',
      accountId: bank.id,
      amount: 50_00,
      categoryId: categoryId('Food'),
      date: '2019-04-02',
    });
    await createTxn({
      type: 'income',
      accountId: bank.id,
      amount: 1_000_00,
      categoryId: categoryId('Salary'),
      date: '2019-04-03',
    });
    type Row = { amount: number; type: string };
    const list = async (q: string) => (await api<Row[]>('GET', `/transactions?${q}`)).body;
    expect((await list('from=2019-04-01&to=2019-04-30')).length).toBe(3);
    expect((await list('from=2019-03-01&to=2019-04-30&kind=spending')).map((t) => t.type)).toEqual([
      'refund',
      'expense',
      'expense',
    ]);
    expect((await list('kind=income')).map((t) => t.amount)).toEqual([1_000_00]);
    expect((await list('merchant=cafe%20x')).length).toBe(2);
    expect((await api<Err>('GET', '/transactions?from=2019-02-30')).status).toBe(400);
  });
});

describe('GET /api/export/:table and the backup', () => {
  const page = (table: string, q = '') => api<ExportPage & Err>('GET', `/export/${table}${q}`);

  it('pages by id, includes soft-deleted rows, and only serves the allowlist', async () => {
    const first = (await page('categories', '?limit=2')).body;
    expect(first.columns).toContain('parent_id');
    // U3: a category's icon and colour travel with the backup (SPEC §6.2).
    expect(first.columns).toEqual(expect.arrayContaining(['icon', 'color']));
    expect(first.rows.length).toBe(2);
    expect(first.next).not.toBeNull();
    const second = (await page('categories', `?limit=2&after=${first.next}`)).body;
    expect(second.rows[0]![0]).not.toBe(first.rows[1]![0]);

    const bank = await createAccount({ openingDate: '2019-01-01' });
    const gone = await spend(bank.id, '2019-04-01', 100_00, 'Food');
    await api('DELETE', `/transactions/${gone.body.id}`);
    const txns = (await page('transactions')).body;
    const deletedAt = txns.columns.indexOf('deleted_at');
    expect(txns.rows.length).toBe(1);
    expect(txns.rows[0]![deletedAt]).not.toBeNull();
    expect(txns.next).toBeNull();

    for (const t of ['job_runs', 'd1_migrations', 'sqlite_master']) {
      expect((await page(t)).status).toBe(404);
    }
    expect((await page('labels', '?limit=1001')).status).toBe(400);
  });

  it('round trip: export → SQL → an emptied database → identical rows', async () => {
    const { bank } = await importedScenario();
    const trip = (await api<{ id: string }>('POST', '/labels', { name: "Mum's trip" })).body;
    const travel = await spend(bank.id, '2019-05-20', 600_00, 'Travel', {
      labelIds: [trip.id],
      note: 'Line one\nit’s "quoted"; done',
    });
    // An owed part (Phase 15) whose linked entry has the lower id, so it is restored first.
    const friend = await createAccount({ name: 'Ravi', type: 'lent', openingDate: '2019-01-01' });
    const linkedId = '00000000-0000-7000-8000-000000000001';
    const shared = await spend(bank.id, '2019-05-21', 300_00, 'Food', {
      part: { id: linkedId, accountId: friend.id, amount: 200_00 },
    });
    expect(shared.status).toBe(201);
    // A statement's import and line travel with the backup (SPEC §6.8, v0.54).
    const stamps = { created_at: NOW, updated_at: NOW };
    await insert('statement_imports', {
      id: 'import-1',
      account_id: bank.id,
      parser: 'hdfc-bank',
      parser_version: 1,
      file_hash: 'a'.repeat(64),
      period_from: '2019-05-01',
      period_to: '2019-05-31',
      opening_balance: 1_000_00,
      closing_balance: 400_00,
      row_count: 1,
      ...stamps,
    });
    await insert('statement_lines', {
      id: 'line-1',
      import_id: 'import-1',
      account_id: bank.id,
      fingerprint: '2019-05-20|-60000|40000|travel shop|1',
      date: '2019-05-20',
      amount: -600_00,
      balance: 400_00,
      description: 'TRAVEL SHOP',
      status: 'matched',
      transaction_id: travel.body.id,
      ...stamps,
    });

    const exportAll = async (): Promise<ExportedTable[]> => {
      const tables: ExportedTable[] = [];
      for (const table of EXPORT_TABLES) {
        const t: ExportedTable = { table, columns: [], rows: [] };
        let after = '';
        for (;;) {
          const p = (await page(table, `?limit=3&after=${encodeURIComponent(after)}`)).body;
          t.columns = p.columns;
          t.rows.push(...p.rows);
          if (!p.next) break;
          after = p.next;
        }
        tables.push(t);
      }
      return tables;
    };
    const before = await exportAll();
    const sql = backupSql(before, NOW);

    for (const table of [...EXPORT_TABLES].reverse()) {
      await env.DB.prepare(`DELETE FROM ${table}`).run();
    }
    await env.DB.batch(splitStatements(sql).map((s) => env.DB.prepare(s)));
    const after = await exportAll();
    expect(after).toEqual(before);
    expect(after.find((t) => t.table === 'transactions')!.columns).toContain('part_of_id');
    const restored = await api<{ part: { id: string } }>('GET', `/transactions/${shared.body.id}`);
    expect(restored.body.part.id).toBe(linkedId);
    expect(after.find((t) => t.table === 'transaction_labels')!.rows.length).toBe(1);
    expect(after.find((t) => t.table === 'statement_imports')!.rows.length).toBe(1);
    expect(after.find((t) => t.table === 'statement_lines')!.rows.length).toBe(1);
  });
});

/** Split a dump into statements at `;` outside quotes, skipping `--` comment lines. */
function splitStatements(sql: string): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  for (const line of sql.split('\n')) {
    if (!quoted && line.startsWith('--')) continue;
    for (const ch of `${line}\n`) {
      current += ch;
      if (ch === "'") quoted = !quoted;
      if (ch === ';' && !quoted) {
        out.push(current.trim());
        current = '';
      }
    }
  }
  return out.filter((s) => s.length > 0);
}
