/**
 * Builds the synthetic import fixtures (5.8.1): `cash-sheet.xlsx`, `expenses.xlsx` and
 * `import-config.json` in this folder. Every name, amount and date is invented (R10). Months are
 * in 2019, before any other test data. Run: pnpm --filter @mm/import exec tsx fixtures/make-fixtures.ts
 *
 * The cash sheet covers: a starting row, a card-netted column (a formula), an AED column written
 * as =<AED>*<rate>, a two-month row (March 2019 skipped), a placeholder row (May 2019) and the
 * sheet's own formulas. The expense export covers INR, AED and IDR rows, a refund, a balance
 * correction, a trip ledger and rows after the last month.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';

const here = dirname(fileURLToPath(import.meta.url));

const BALANCES = ['Bank A', 'Bank B', 'Gulf', 'Wallets', 'Lent Amount'] as const;
type Bal = number | { aed: number; rate: number } | { formula: string; value: number };

interface Spec {
  date: string;
  balances: Bal[];
  fixed?: number;
  other?: number;
  invested?: number;
  extracted?: number;
  counted?: number;
  asset?: number;
  comments?: string;
}

/** Rows of the synthetic cash sheet. */
export const CASH: Spec[] = [
  { date: '2019-01-01', balances: [100_000, 0, 0, 5_000, 0], comments: 'Starting point' },
  {
    date: '2019-02-02',
    balances: [120_000, { formula: '60000-2500', value: 57_500 }, 0, 5_000, 2_000],
    fixed: 90_000,
    invested: 10_000,
    counted: 10_500,
    comments: 'First month',
  },
  {
    date: '2019-03-01',
    balances: [
      110_000,
      { formula: '62000-1500', value: 60_500 },
      { aed: 1_000, rate: 22.5 },
      5_000,
      2_000,
    ],
    fixed: 90_000,
    other: 1_500,
    invested: 10_000,
    counted: 3_500,
    extracted: 1_000,
    comments: 'Gulf account opened',
  },
  // Two months: March 2019 was skipped.
  {
    date: '2019-05-03',
    balances: [150_000, 60_000, { aed: 1_200, rate: 22.75 }, 4_000, 1_000],
    fixed: 180_000,
    invested: 20_000,
    counted: 2_800,
    comments: 'March and April',
  },
  // A placeholder: May repeats April's balances.
  {
    date: '2019-06-01',
    balances: [150_000, 60_000, { aed: 1_200, rate: 22.75 }, 4_000, 1_000],
    comments: 'Placeholder',
  },
  {
    date: '2019-07-02',
    balances: [200_000, 70_000, { aed: 1_500, rate: 23 }, 4_000, 1_000],
    fixed: 180_000,
    invested: 20_000,
    counted: 6_000,
    comments: 'May and June',
  },
];

const valueOf = (b: Bal) =>
  typeof b === 'number' ? b : 'aed' in b ? Math.round(b.aed * b.rate * 100) / 100 : b.value;

async function cashSheet(file: string) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Net Asset');
  ws.addRow([
    'Date',
    ...BALANCES,
    'Total Cash',
    'Fixed Income',
    'Other Income',
    'Total Reduction',
    'Invested Last Month',
    'Extracted Money',
    'Counted Expense',
    'Defict',
    'Asset Value',
    'CashAsset Eq',
    'Passive Income ',
    'Comments',
  ]);
  // Columns: A date, B–F balances, G total cash, H fixed, I other, J reduction, K invested,
  // L extracted, M counted, N deficit, O asset, P cash+asset, Q passive, R comments.
  let prevTc = 0;
  let prevAsset = 0;
  CASH.forEach((s, i) => {
    const r = i + 2;
    const tc = s.balances.reduce<number>((sum, b) => sum + valueOf(b), 0);
    const fixed = s.fixed ?? 0;
    const other = s.other ?? 0;
    const invested = s.invested ?? 0;
    const extracted = s.extracted ?? 0;
    const counted = s.counted ?? 0;
    const tr = i === 0 ? 0 : prevTc + fixed + other - tc;
    const asset = s.asset ?? prevAsset + invested;
    const row = ws.getRow(r);
    const [y, m, d] = s.date.split('-').map(Number) as [number, number, number];
    row.getCell(1).value = new Date(Date.UTC(y, m - 1, d));
    s.balances.forEach((b, j) => {
      const cell = row.getCell(2 + j);
      if (typeof b === 'number') cell.value = b;
      else if ('aed' in b) cell.value = { formula: `${b.aed}*${b.rate}`, result: valueOf(b) };
      else cell.value = { formula: b.formula, result: b.value };
    });
    row.getCell(7).value = { formula: `SUM(B${r}:F${r})`, result: tc };
    row.getCell(8).value = fixed;
    row.getCell(9).value = other;
    row.getCell(10).value = i === 0 ? 0 : { formula: `(G${r - 1}+H${r}+I${r}-G${r})`, result: tr };
    row.getCell(11).value = invested;
    row.getCell(12).value = extracted;
    row.getCell(13).value = counted;
    row.getCell(14).value = {
      formula: `K${r}+L${r}+M${r}-J${r}`,
      result: invested + extracted + counted - tr,
    };
    row.getCell(15).value = asset;
    row.getCell(16).value = { formula: `(O${r}+G${r})`, result: tc + asset };
    row.getCell(17).value =
      i === 0 ? 0 : { formula: `(O${r}-O${r - 1}-K${r})`, result: asset - prevAsset - invested };
    if (s.comments) row.getCell(18).value = s.comments;
    row.commit();
    prevTc = tc;
    prevAsset = asset;
  });
  await wb.xlsx.writeFile(file);
}

/** Rows of the synthetic expense export: [date-time, account, category, note, INR, type, amount, currency]. */
export const EXPENSES: [string, string, string | null, string, number, string, number, string][] = [
  ['2019-02-03T09:15', 'Main', '🍔Food', 'Lunch', 450, 'Exp.', 450, 'INR'],
  ['2019-02-05T21:40', 'Main', '🍔Food', 'Swiggy dinner', 650, 'Exp.', 650, 'INR'],
  ['2019-02-09T11:00', 'Main', '🛒Groceries', 'Weekly shop', 1_900, 'Exp.', 1_900, 'INR'],
  ['2019-02-10T08:00', 'Main', null, 'Misc', 100, 'Exp.', 100, 'INR'],
  ['2019-02-12T10:00', 'Main', '🛍Shopping', 'Returned shirt', 300, 'Income', 300, 'INR'],
  ['2019-02-14T10:00', 'Main', null, 'Balance fix', 999, 'Income Balance', 999, 'INR'],
  ['2019-03-20T19:30', 'Main', '🚕Taxi', 'Airport cab', 1_200, 'Exp.', 1_200, 'INR'],
  ['2019-04-02T13:00', 'Island trip', '🍔Food', 'Beach cafe', 540, 'Exp.', 100_000, 'IDR'],
  ['2019-04-03T18:20', 'Island trip', '🏨Stay', 'Guest house', 1_620, 'Exp.', 300_000, 'IDR'],
  ['2019-04-15T12:00', 'Main', '🍔Food', 'Dubai lunch', 1_137.5, 'Exp.', 50, 'AED'],
  ['2019-06-10T09:00', 'Main', '🛒Groceries', 'Weekly shop', 2_100, 'Exp.', 2_100, 'INR'],
  ['2019-08-01T09:00', 'Main', '🛒Groceries', 'Next month', 500, 'Exp.', 500, 'INR'],
];

async function expenses(file: string) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow([
    'Period',
    'Accounts',
    'Category',
    'Subcategory',
    'Note',
    'INR',
    'Income/Expense',
    'Tag',
    'Description',
    'Amount',
    'Currency',
    'Accounts',
  ]);
  for (const [at, account, category, note, inr, type, amount, currency] of EXPENSES) {
    const [d, t] = at.split('T') as [string, string];
    const [y, m, day] = d.split('-').map(Number) as [number, number, number];
    const [h, min] = t.split(':').map(Number) as [number, number];
    ws.addRow([
      new Date(Date.UTC(y, m - 1, day, h, min)),
      account,
      category,
      null,
      note,
      inr,
      type,
      null,
      null,
      amount,
      currency,
      amount,
    ]);
  }
  await wb.xlsx.writeFile(file);
}

export const CONFIG = {
  files: { cashSheet: 'cash-sheet.xlsx', expenses: 'expenses.xlsx' },
  baseCurrency: 'INR',
  cashSheet: {
    tab: 'Net Asset',
    accounts: [
      { column: 'Bank A', name: 'Fixture Bank A', type: 'bank', currency: 'INR' },
      { column: 'Bank B', name: 'Fixture Bank B', type: 'bank', currency: 'INR' },
      { column: 'Gulf', name: 'Fixture Gulf', type: 'bank', currency: 'AED' },
      { column: 'Wallets', name: 'Fixture Wallets', type: 'wallet', currency: 'INR' },
      { column: 'Lent Amount', name: 'Fixture Lent', type: 'lent', currency: 'INR' },
    ],
    placeholderMonths: ['2019-05'],
  },
  expenses: {
    mainAccount: 'Main',
    accountName: 'Imported expenses',
    categoryMap: {
      Food: 'Food',
      Groceries: 'Groceries',
      Taxi: 'Transport > Cab & auto',
      Stay: 'Travel > Hotels',
    },
    keywordRules: [{ from: 'Food', match: 'swiggy|zomato', to: 'Food > Food delivery' }],
  },
  corrections: [{ kind: 'addProperty', month: '2019-06', amount: '50000', note: 'Synthetic plot' }],
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await cashSheet(join(here, 'cash-sheet.xlsx'));
  await expenses(join(here, 'expenses.xlsx'));
  writeFileSync(join(here, 'import-config.json'), JSON.stringify(CONFIG, null, 2) + '\n');
  console.log('Wrote the synthetic fixtures.');
}
