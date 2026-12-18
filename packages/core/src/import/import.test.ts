import { describe, expect, it } from 'vitest';
import { GIFTS_ID, OTHER_ID, PROPERTY_ID, STARTER_CATEGORIES } from '../categories';
import { decimalToScaled, applyRate } from '../fx';
import {
  FIGURE_KEYS,
  ImportConfigSchema,
  buildImportBatch,
  decimalToMinor,
  mapExpenses,
  normaliseCategory,
  parseAmountTimesRate,
  readCashSheet,
  resolveCategoryPath,
  stableUuidV7,
  type CashRow,
  type ExpenseRow,
  type FigureKey,
  type ImportConfigInput,
  type SheetCell,
} from './index';

// Synthetic data only: invented accounts, amounts, dates and trip names.
/** A small deterministic hash for tests (the import script uses SHA-256). */
const sha = (key: string) => {
  const out = new Uint8Array(16);
  let h = 2166136261;
  for (let i = 0; i < out.length; i++) {
    for (const ch of `${key}#${i}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    out[i] = h & 0xff;
  }
  return out;
};
const catId = (name: string) => STARTER_CATEGORIES.find((c) => c.name === name)!.id;

function config(over: Partial<ImportConfigInput> = {}) {
  return ImportConfigSchema.parse({
    files: { cashSheet: 'cash.xlsx', expenses: 'expenses.xlsx' },
    cashSheet: {
      accounts: [
        { column: 'BANK1', name: 'Bank One', type: 'bank', currency: 'INR' },
        { column: 'BANK2', name: 'Bank Two', type: 'bank', currency: 'INR' },
        { column: 'GULF', name: 'Gulf Bank', type: 'bank', currency: 'AED' },
        { column: 'LENT', name: 'Lent', type: 'lent', currency: 'INR' },
      ],
      ...over.cashSheet,
    },
    expenses: {
      mainAccount: 'Main',
      categoryMap: { 'Food & Dining': 'Food', Grocery: 'Groceries', Cab: 'Transport > Cab & auto' },
      keywordRules: [{ from: 'Food & Dining', match: 'swiggy|zomato', to: 'Food > Food delivery' }],
      ...over.expenses,
    },
    corrections: over.corrections ?? [],
  });
}

const cell = (value: number | null, formula: string | null = null): SheetCell => ({
  value: value === null ? null : String(value),
  formula,
});

type Rupees = Partial<Record<FigureKey, number>>;
let rowNo = 1;
/** A sheet row: balances in rupees (a string is an `=a*b` formula for the AED column). */
function row(
  date: string,
  balances: Record<string, number | string>,
  figures: Rupees,
  extra: { comments?: string; passiveFormula?: string | null } = {},
): CashRow {
  rowNo++;
  const b: Record<string, SheetCell> = {};
  for (const [col, v] of Object.entries(balances)) {
    if (typeof v === 'string') {
      const [a, r] = v.split('*').map(Number);
      b[col] = cell(Number((a! * r!).toFixed(4)), v);
    } else b[col] = cell(v);
  }
  const f = Object.fromEntries(FIGURE_KEYS.map((k) => [k, cell(figures[k] ?? 0)])) as Record<
    FigureKey,
    SheetCell
  >;
  f.passiveIncome = {
    value: String(figures.passiveIncome ?? 0),
    formula:
      extra.passiveFormula === undefined
        ? `(Q${rowNo}-Q${rowNo - 1}-M${rowNo})`
        : extra.passiveFormula,
  };
  return { row: rowNo, date, balances: b, figures: f, comments: extra.comments ?? null };
}

/** A consistent sheet: each month's figures follow from the balances and the previous row. */
function sheet(
  specs: {
    date: string;
    balances: Record<string, number | string>;
    income?: number;
    invested?: number;
    extracted?: number;
    counted?: number;
    asset?: number;
    comments?: string;
  }[],
): CashRow[] {
  rowNo = 1;
  let prevTc = 0;
  let prevAsset = 0;
  return specs.map((s, i) => {
    const tc = Object.values(s.balances).reduce<number>(
      (sum, v) =>
        sum +
        (typeof v === 'string'
          ? v
              .split('*')
              .map(Number)
              .reduce((a, b) => a * b)
          : v),
      0,
    );
    const income = s.income ?? 0;
    const tr = i === 0 ? 0 : prevTc + income - tc;
    const invested = s.invested ?? 0;
    const asset = s.asset ?? prevAsset + invested;
    const r = row(
      s.date,
      s.balances,
      {
        totalCash: tc,
        fixedIncome: income,
        totalReduction: tr,
        invested,
        extracted: s.extracted ?? 0,
        countedExpense: s.counted ?? 0,
        deficit: invested + (s.extracted ?? 0) + (s.counted ?? 0) - tr,
        assetValue: asset,
        cashAssetEq: tc + asset,
        passiveIncome: i === 0 ? 0 : asset - prevAsset - invested,
      },
      { comments: s.comments },
    );
    prevTc = tc;
    prevAsset = asset;
    return r;
  });
}

const B = (bank1: number, extra: Record<string, number | string> = {}) => ({
  BANK1: bank1,
  BANK2: 0,
  GULF: 0,
  LENT: 0,
  ...extra,
});

describe('numbers', () => {
  it('turns decimal text into minor units exactly, half away from zero', () => {
    expect(decimalToMinor('12.345')).toBe(1235);
    expect(decimalToMinor('-12.345')).toBe(-1235);
    expect(decimalToMinor('-0.004')).toBe(0);
    expect(decimalToMinor('1e-7')).toBe(0);
    expect(decimalToMinor('5e3')).toBe(500000);
    expect(decimalToMinor('123456789.99')).toBe(12345678999);
    expect(decimalToMinor('0.1', 3)).toBe(100);
    expect(() => decimalToMinor('abc')).toThrow(RangeError);
  });

  it('reads =<amount>*<rate> and nothing else', () => {
    expect(parseAmountTimesRate('1000.5*22.95')).toEqual({
      amount: 100050,
      rate: decimalToScaled('22.95'),
    });
    expect(parseAmountTimesRate('=( 2500 * 23.1 )')).toEqual({
      amount: 250000,
      rate: decimalToScaled('23.1'),
    });
    expect(parseAmountTimesRate('1000+5')).toBeNull();
    expect(parseAmountTimesRate('A1*23')).toBeNull();
    expect(parseAmountTimesRate('1000*23*2')).toBeNull();
  });
});

describe('stable ids', () => {
  it('are valid UUIDv7s, the same for the same key, different for others', () => {
    const a = stableUuidV7('k1', '2019-03-31', sha);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(stableUuidV7('k1', '2019-03-31', sha)).toBe(a);
    expect(stableUuidV7('k2', '2019-03-31', sha)).not.toBe(a);
    // The timestamp part follows the date, so ids sort by date.
    expect(stableUuidV7('k1', '2018-01-01', sha) < a).toBe(true);
  });
});

describe('readCashSheet', () => {
  it('reads a row dated early in M+1 as M, with the first row as the starting point', () => {
    const rows = sheet([
      { date: '2020-06-01', balances: B(100_000) },
      { date: '2020-07-03', balances: B(120_000), income: 50_000, counted: 30_000 },
      { date: '2020-08-01', balances: B(110_000), income: 0, counted: 10_000, comments: ' Hello ' },
    ]);
    const r = readCashSheet(rows, config());
    expect(r.errors).toEqual([]);
    expect(r.startMonth).toBe('2020-05');
    expect(r.months.map((m) => m.month)).toEqual(['2020-06', '2020-07']);
    expect(r.months[0]!.figures).toMatchObject({
      totalCash: 120_000_00,
      fixedIncome: 50_000_00,
      totalReduction: 30_000_00,
      deficit: 0,
    });
    expect(r.months[1]!.notes).toBe('Hello');
    expect(r.months.flatMap((m) => m.checks).every((c) => c.ok)).toBe(true);
    // Only used columns become accounts; the starting row gives the first snapshots.
    expect(r.accounts.map((a) => [a.name, a.firstMonth])).toEqual([['Bank One', '2020-05']]);
    expect(r.snapshots.filter((s) => s.column === 'BANK1').map((s) => s.month)).toEqual([
      '2020-05',
      '2020-06',
      '2020-07',
    ]);
  });

  it('puts a two-month row on the later month and marks the skipped month combined', () => {
    const rows = sheet([
      { date: '2020-06-01', balances: B(100_000) },
      { date: '2020-07-02', balances: B(90_000) },
      { date: '2020-09-04', balances: B(80_000) },
    ]);
    const r = readCashSheet(rows, config());
    expect(r.errors).toEqual([]);
    expect(r.months.map((m) => m.month)).toEqual(['2020-06', '2020-08']);
    expect([...r.combined]).toEqual([['2020-07', '2020-08']]);
    expect(r.months[1]!.combinedFrom).toBe('2020-07');
    expect(r.snapshots.some((s) => s.month === '2020-07')).toBe(false);
  });

  it('combines a placeholder row with the next month', () => {
    const rows = sheet([
      { date: '2020-06-01', balances: B(100_000) },
      { date: '2020-07-02', balances: B(90_000) },
      { date: '2020-08-02', balances: B(90_000) }, // repeats the previous balances
      { date: '2020-09-01', balances: B(70_000) },
    ]);
    const r = readCashSheet(
      rows,
      config({
        cashSheet: { accounts: config().cashSheet.accounts, placeholderMonths: ['2020-07'] },
      }),
    );
    expect(r.errors).toEqual([]);
    expect(r.months.map((m) => m.month)).toEqual(['2020-06', '2020-08']);
    expect(r.combined.get('2020-07')).toBe('2020-08');
    expect(r.snapshots.some((s) => s.month === '2020-07')).toBe(false);
  });

  it('reads the AED column from its formula: the AED balance and that month’s rate', () => {
    const rows = sheet([
      { date: '2020-06-01', balances: B(100_000) },
      { date: '2020-07-01', balances: B(100_000, { GULF: '1000.5*22.95' }) },
      { date: '2020-08-01', balances: B(100_000, { GULF: '2000*23.1' }) },
    ]);
    const r = readCashSheet(rows, config());
    expect(r.errors).toEqual([]);
    const gulf = r.accounts.find((a) => a.column === 'GULF')!;
    expect(gulf).toMatchObject({ currency: 'AED', firstMonth: '2020-06' });
    expect(r.snapshots.filter((s) => s.column === 'GULF')).toEqual([
      { month: '2020-06', column: 'GULF', balance: 100050 },
      { month: '2020-07', column: 'GULF', balance: 200000 },
    ]);
    expect(r.rates).toEqual([
      { month: '2020-06', currency: 'AED', rate: decimalToScaled('22.95') },
      { month: '2020-07', currency: 'AED', rate: decimalToScaled('23.1') },
    ]);
    // Total Cash is checked with the AED balance valued at the sheet's own rate.
    const tc = r.months[0]!.checks.find((c) => c.figure === 'totalCash')!;
    expect(tc.recomputed).toBe(
      100_000_00 + applyRate(100050, 'AED', 'INR', decimalToScaled('22.95')),
    );
    expect(tc.ok).toBe(true);
  });

  it('refuses a non-zero AED cell that isn’t =<amount>*<rate>', () => {
    const rows = sheet([
      { date: '2020-06-01', balances: B(100_000) },
      { date: '2020-07-01', balances: B(100_000, { GULF: 23_000 }) },
    ]);
    expect(readCashSheet(rows, config()).errors).toEqual([
      'Row 3: GULF must be 0 or written as =<AED amount>*<rate>.',
    ]);
  });

  it('takes a card-netted cell’s cached value, whatever its formula', () => {
    const rows = sheet([
      { date: '2020-06-01', balances: B(100_000) },
      { date: '2020-07-01', balances: B(100_000, { BANK2: 48_000 }) },
    ]);
    rows[1]!.balances = {
      ...rows[1]!.balances,
      BANK2: { value: '48000', formula: '50000 - 1500 - 500' },
    };
    const r = readCashSheet(rows, config());
    expect(r.errors).toEqual([]);
    expect(r.snapshots.find((s) => s.column === 'BANK2')!.balance).toBe(48_000_00);
  });

  it('flags a mismatch beyond ₹1, and accepts one within it', () => {
    const rows = sheet([
      { date: '2020-06-01', balances: B(100_000) },
      { date: '2020-07-01', balances: B(90_000), counted: 10_000 },
      { date: '2020-08-01', balances: B(80_000), counted: 10_000 },
    ]);
    rows[1]!.figures = { ...rows[1]!.figures, totalReduction: cell(10_000.99) };
    rows[2]!.figures = { ...rows[2]!.figures, deficit: cell(-5) };
    const r = readCashSheet(rows, config());
    expect(r.months[0]!.checks.every((c) => c.ok)).toBe(true);
    expect(r.months[1]!.checks.find((c) => c.figure === 'deficit')).toMatchObject({
      sheet: -500,
      recomputed: 0,
      ok: false,
    });
  });

  it('lists a hand-edited Passive Income cell instead of failing it', () => {
    const rows = sheet([
      { date: '2020-06-01', balances: B(100_000) },
      { date: '2020-07-01', balances: B(100_000), asset: 50_000 },
      { date: '2020-08-01', balances: B(100_000), asset: 60_000 },
    ]);
    // Row 3 was typed over by hand; row 2 keeps the usual formula but a wrong value.
    rows[2]!.figures = {
      ...rows[2]!.figures,
      passiveIncome: { value: '7000', formula: '(Q4-Q3-M4)/2' },
    };
    rows[1]!.figures = {
      ...rows[1]!.figures,
      passiveIncome: { value: '1', formula: '(Q3-Q2-M3)' },
    };
    const r = readCashSheet(rows, config());
    expect(r.months[1]!.passiveIncomeEdited).toBe(true);
    expect(r.months[1]!.checks.every((c) => c.ok)).toBe(true);
    expect(r.months[0]!.passiveIncomeEdited).toBe(false);
    expect(r.months[0]!.checks.find((c) => c.figure === 'passiveIncome')!.ok).toBe(false);
  });

  it('stops at lastMonth and refuses gaps and late dates', () => {
    const rows = sheet([
      { date: '2020-06-01', balances: B(100_000) },
      { date: '2020-07-01', balances: B(100_000) },
      { date: '2020-08-01', balances: B(100_000) },
    ]);
    const cfg = config();
    cfg.cashSheet.lastMonth = '2020-06';
    expect(readCashSheet(rows, cfg).months.map((m) => m.month)).toEqual(['2020-06']);
    const bad = sheet([
      { date: '2020-06-01', balances: B(1) },
      { date: '2020-07-20', balances: B(1) },
      { date: '2020-11-01', balances: B(1) },
    ]);
    expect(readCashSheet(bad, config()).errors).toEqual([
      "Row 3: dated after the 15th, so it isn't a month's close.",
      'Row 4: follows a gap of 3 months.',
    ]);
  });
});

let exRow = 1;
function ex(over: Partial<ExpenseRow> & Pick<ExpenseRow, 'date' | 'inr'>): ExpenseRow {
  exRow++;
  return {
    row: exRow,
    account: 'Main',
    category: '🍔Food & Dining',
    note: null,
    description: null,
    type: 'Exp.',
    amount: over.amount ?? over.inr,
    currency: 'INR',
    ...over,
  };
}

describe('mapExpenses', () => {
  const months = new Set(['2023-10', '2023-12']);
  const combined = new Map([['2023-11', '2023-12']]);

  it('maps types, amounts, categories, labels and months', () => {
    const r = mapExpenses(
      [
        ex({ date: '2023-10-05', inr: '450', note: 'Swiggy dinner' }),
        ex({ date: '2023-10-06', inr: '1200', category: 'Grocery' }),
        ex({ date: '2023-10-07', inr: '2287.5', amount: '100', currency: 'AED', category: 'Cab' }),
        ex({
          date: '2023-11-02',
          inr: '540',
          amount: '100000',
          currency: 'IDR',
          account: 'Island trip',
          category: 'Shopping spree',
        }),
        ex({ date: '2023-12-01', inr: '300', type: 'Income' }),
        ex({ date: '2023-12-02', inr: '999', type: 'Income Balance' }),
        ex({ date: '2023-12-03', inr: '80', category: null }),
        ex({ date: '2023-09-30', inr: '10' }),
        ex({ date: '2024-01-01', inr: '10' }),
        ex({ date: '2023-12-04', inr: '0' }),
      ],
      config(),
      months,
      combined,
    );
    expect(r.errors).toEqual([]);
    expect(r.skipped).toEqual({ balanceCorrections: 1, zero: 1, before: 1, after: 1 });
    expect(
      r.expenses.map((e) => [e.month, e.type, e.baseAmount, e.categoryId, e.categoryRule]),
    ).toEqual([
      ['2023-10', 'expense', 450_00, catId('Food delivery'), 'keyword'],
      ['2023-10', 'expense', 1_200_00, catId('Groceries'), 'map'],
      ['2023-10', 'expense', 2_287_50, catId('Cab & auto'), 'map'],
      ['2023-12', 'expense', 540_00, OTHER_ID, 'other'],
      ['2023-12', 'refund', 300_00, catId('Food'), 'map'],
      ['2023-12', 'expense', 80_00, OTHER_ID, 'other'],
    ]);
    expect(r.expenses[2]!.original).toEqual({ amount: 100_00, currency: 'AED' });
    expect(r.expenses[3]!.original?.currency).toBe('IDR');
    expect(r.expenses[3]!.date).toBe('2023-11-02'); // keeps its own date in the combined month
    expect(r.expenses[3]!.label).toBe('Island trip');
    expect(r.expenses[0]!.label).toBeNull();
    expect([...r.unmapped]).toEqual([
      ['Shopping spree', 1],
      ['(uncategorised)', 1],
    ]);
  });

  it('refuses unknown types, negative amounts and unknown target categories', () => {
    const r = mapExpenses(
      [
        ex({ date: '2023-10-05', inr: '10', type: 'Transfer' }),
        ex({ date: '2023-10-05', inr: '-10' }),
      ],
      config({ expenses: { mainAccount: 'Main', categoryMap: { X: 'Nope' } } }),
      months,
      combined,
    );
    expect(r.errors).toEqual([
      'categoryMap: "Nope" isn\'t an expense category.',
      'Expense row ' + (exRow - 1) + ': unknown type "Transfer".',
      'Expense row ' + exRow + ': negative amount.',
    ]);
  });

  it('normalises export categories and resolves app category paths', () => {
    expect(normaliseCategory('🪑 Household  ')).toBe('household');
    expect(resolveCategoryPath('food > restaurants')).toBe(catId('Restaurants'));
    expect(resolveCategoryPath('Property')).toBe(PROPERTY_ID);
    expect(resolveCategoryPath('Salary')).toBeNull(); // income categories aren't targets
    expect(resolveCategoryPath('Food > Nope')).toBeNull();
  });
});

describe('buildImportBatch', () => {
  const cash = () =>
    sheet([
      { date: '2023-09-01', balances: B(100_000, { LENT: -5_000 }) },
      // September: before the expense app → the whole Counted Expense goes to Other.
      {
        date: '2023-10-01',
        balances: B(110_000, { LENT: -5_000 }),
        income: 40_000,
        counted: 30_000,
        comments: 'note',
      },
      // October: itemised 2,000 of 3,000, plus Extracted Money 500.
      {
        date: '2023-11-02',
        balances: B(146_500, { LENT: -5_000 }),
        income: 40_000,
        counted: 3_000,
        extracted: 500,
      },
      // December (November skipped): itemised above Counted Expense → a refund to Other.
      {
        date: '2024-01-03',
        balances: B(186_000, { LENT: -5_000 }),
        income: 40_000,
        counted: 1_000,
      },
    ]);
  const expenses = () => [
    ex({ date: '2023-10-05', inr: '1500' }),
    ex({ date: '2023-10-06', inr: '500', category: 'Grocery', account: 'Coast trip' }),
    ex({ date: '2023-11-20', inr: '700' }),
    ex({ date: '2023-12-01', inr: '500' }),
  ];

  it('adds up every month to the sheet with at most one adjustment of each kind', () => {
    const b = buildImportBatch(cash(), expenses(), config(), sha);
    expect(b.report.errors).toEqual([]);
    expect(b.report.ok).toBe(true);
    expect(b.report.months.map((m) => [m.month, m.categories, m.adjustments])).toEqual([
      ['2023-09', { expected: 30_000_00, actual: 30_000_00, ok: true }, 1],
      ['2023-10', { expected: 3_500_00, actual: 3_500_00, ok: true }, 2],
      ['2023-12', { expected: 1_000_00, actual: 1_000_00, ok: true }, 1],
    ]);
    const adj = b.transactions.filter((t) => t.isAdjustment);
    expect(adj.map((t) => [t.date, t.type, t.amount, t.categoryId])).toEqual([
      ['2023-09-30', 'expense', 30_000_00, OTHER_ID],
      ['2023-10-31', 'expense', 500_00, GIFTS_ID],
      ['2023-10-31', 'expense', 1_000_00, OTHER_ID],
      ['2023-12-31', 'refund', 200_00, OTHER_ID],
    ]);
  });

  it('stores locked-month figures, combined months, accounts and labels', () => {
    const b = buildImportBatch(cash(), expenses(), config(), sha);
    expect(b.closes.map((c) => [c.month, c.combinedInto, c.figures !== null])).toEqual([
      ['2023-09', null, true],
      ['2023-10', null, true],
      ['2023-11', '2023-12', false],
      ['2023-12', null, true],
    ]);
    expect(b.closes[1]!.figures).toMatchObject({
      totalCash: 141_500_00,
      income: 40_000_00,
      countedExpense: 3_500_00,
      extracted: 500_00,
      sheetCountedExpense: 3_000_00,
      totalReduction: 3_500_00,
      deficit: 0,
      unaccountedSpend: 0,
    });
    expect(b.closes[0]!.notes).toBe('note');
    const imported = b.accounts.find((a) => a.name === 'Imported expenses')!;
    expect(imported).toMatchObject({
      type: 'other',
      status: 'closed',
      openingDate: '2023-09-01',
      closedOn: '2023-12-31',
      hideBalance: true,
    });
    expect(b.accounts.find((a) => a.name === 'Lent')).toMatchObject({
      type: 'lent',
      openingDate: '2023-08-01',
    });
    expect(b.labels.map((l) => l.name)).toEqual(['Coast trip']);
    expect(b.transactionLabels).toHaveLength(1);
    expect(b.report.summary).toMatchObject({
      months: 3,
      combinedMonths: 1,
      expenses: 4,
      adjustments: 4,
    });
  });

  it('applies the owner-approved corrections', () => {
    const b = buildImportBatch(
      cash(),
      expenses(),
      config({
        corrections: [
          { kind: 'addProperty', month: '2023-10', amount: '250000', note: 'Plot' },
          { kind: 'unitemisedToProperty', month: '2023-09' },
        ],
      }),
      sha,
    );
    expect(b.report.ok).toBe(true);
    const oct = b.report.months.find((m) => m.month === '2023-10')!;
    expect(oct.corrections).toEqual([
      {
        kind: 'addProperty',
        amount: 250_000_00,
        note: 'Plot',
        before: { countedExpense: 3_500_00, deficit: 0 },
        after: { countedExpense: 253_500_00, deficit: 250_000_00 },
      },
    ]);
    expect(b.closes.find((c) => c.month === '2023-10')!.figures).toMatchObject({
      countedExpense: 253_500_00,
      deficit: 250_000_00,
    });
    const sept = b.transactions.find((t) => t.isAdjustment && t.date === '2023-09-30')!;
    expect(sept.categoryId).toBe(PROPERTY_ID);
    expect(b.closes.find((c) => c.month === '2023-09')!.figures!.countedExpense).toBe(30_000_00);
  });

  it('gives every row the same id on a re-run', () => {
    const a = buildImportBatch(cash(), expenses(), config(), sha);
    const b = buildImportBatch(cash(), expenses(), config(), sha);
    const ids = (x: typeof a) => [
      ...x.accounts.map((r) => r.id),
      ...x.snapshots.map((r) => r.id),
      ...x.closes.map((r) => r.id),
      ...x.transactions.map((r) => r.id),
      ...x.labels.map((r) => r.id),
    ];
    expect(ids(b)).toEqual(ids(a));
    expect(new Set(ids(a)).size).toBe(ids(a).length);
  });

  it('is not ok when a figure mismatches or a correction names another month', () => {
    const rows = cash();
    rows[2]!.figures = { ...rows[2]!.figures, cashAssetEq: cell(1) };
    const b = buildImportBatch(
      rows,
      expenses(),
      config({ corrections: [{ kind: 'unitemisedToProperty', month: '2030-01' }] }),
      sha,
    );
    expect(b.report.ok).toBe(false);
    expect(b.report.summary.mismatches).toBe(1);
    expect(b.report.errors).toEqual(['Correction for 2030-01: not an imported month.']);
  });
});
