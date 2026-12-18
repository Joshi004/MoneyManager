import { describe, expect, it } from 'vitest';
import { USD_RATE } from './fx';
import { importedMonthView, type ImportedCloseColumns } from './imported-month';

const columns: ImportedCloseColumns = {
  combinedInto: null,
  totalCash: 100_000_00,
  fixedIncome: 50_000_00,
  otherIncome: 1_000_00,
  income: 51_000_00,
  sheetCountedExpense: 20_000_00,
  extracted: 5_000_00,
  countedExpense: 25_000_00,
  invested: 10_000_00,
  totalReduction: 36_000_00,
  deficit: -1_000_00,
  unaccountedSpend: 1_000_00,
  assetValue: 200_000_00,
  marketGain: 3_000_00,
};
const categories = [
  { id: 'food', name: 'Food', parentId: null },
  { id: 'cafe', name: 'Cafe', parentId: 'food' },
  { id: 'gifts', name: 'Gifts', parentId: null },
];
const txn = (
  date: string,
  amount: number,
  categoryId: string,
  type: 'expense' | 'refund' = 'expense',
) => ({
  type,
  status: 'confirmed' as const,
  date,
  currency: 'INR',
  amount,
  baseAmount: amount,
  categoryId,
  deletedAt: null,
});

describe('importedMonthView', () => {
  const base = {
    month: '2019-04',
    baseCurrency: 'INR',
    close: columns,
    combinedFrom: [],
    snapshots: [],
    closingRates: {},
    categories,
    // Spending as the import leaves it: equal to the stored Counted + Extracted.
    transactions: [txn('2019-04-15', 20_000_00, 'food'), txn('2019-04-30', 5_000_00, 'gifts')],
  };

  it('shows the stored sheet figures, Cash+Asset Eq derived', () => {
    const v = importedMonthView(base);
    expect(v.figures).toMatchObject({
      totalCash: 100_000_00,
      deficit: -1_000_00,
      unaccountedSpend: 1_000_00,
      cashAssetEq: 300_000_00,
      marketGain: 3_000_00,
      // Income − Counted − Extracted + Deficit = 51,000 − 25,000 − 1,000.
      savings: 25_000_00,
    });
    expect(v.combinedInto).toBeNull();
  });

  it('an edit to the spending moves Unaccounted, not the savings (v0.10)', () => {
    const added = importedMonthView({
      ...base,
      transactions: [...base.transactions, txn('2019-04-20', 400_00, 'food')],
    });
    expect(added.spending).toBe(25_400_00);
    expect(added.figures).toMatchObject({ unaccountedSpend: 600_00, savings: 25_000_00 });
    // Unaccounted can turn negative when more is recorded than the balances allow.
    const more = importedMonthView({
      ...base,
      transactions: [...base.transactions, txn('2019-04-20', 1_500_00, 'food')],
    });
    expect(more.figures?.unaccountedSpend).toBe(-500_00);
    expect(more.figures?.deficit).toBe(-1_000_00);
  });

  it('a combined month has no figures of its own', () => {
    const v = importedMonthView({
      ...base,
      close: { ...columns, combinedInto: '2019-05', totalCash: null },
    });
    expect(v.figures).toBeNull();
    expect(v.combinedInto).toBe('2019-05');
  });

  it('breaks spending down live, merging the combined months and rolling up sub-categories', () => {
    const v = importedMonthView({
      ...base,
      combinedFrom: ['2019-03'],
      transactions: [
        txn('2019-03-10', 400_00, 'cafe'),
        txn('2019-04-02', 600_00, 'food'),
        txn('2019-04-30', 5_000_00, 'gifts'),
        txn('2019-04-12', 100_00, 'food', 'refund'),
        txn('2019-02-28', 999_00, 'food'), // outside the month: ignored
      ],
    });
    expect(v.combinedFrom).toEqual(['2019-03']);
    expect(v.spendingByCategory).toEqual([
      { categoryId: 'gifts', name: 'Gifts', amount: 5_000_00 },
      { categoryId: 'food', name: 'Food', amount: 900_00 },
    ]);
    expect(v.spending).toBe(5_900_00);
  });

  it('values foreign balances at the month rate', () => {
    const v = importedMonthView({
      ...base,
      snapshots: [
        { accountId: 'b', name: 'Bank', currency: 'INR', balance: 10_00 },
        { accountId: 'a', name: 'AED bank', currency: 'AED', balance: 100_00 },
        { accountId: 'u', name: 'USD bank', currency: 'USD', balance: 1_00 },
      ],
      closingRates: { AED: 22.5 * USD_RATE },
    });
    expect(v.snapshots.map((s) => [s.name, s.baseBalance])).toEqual([
      ['AED bank', 2_250_00],
      ['Bank', 10_00],
      ['USD bank', null],
    ]);
  });
});
