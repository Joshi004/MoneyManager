import type { Transaction } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  dayTotal,
  exportSpan,
  groupLedger,
  listMeasure,
  listTotals,
  listQuery,
  owedFilter,
  rangeText,
  readListParams,
  sortLedger,
  summaryParts,
} from './transactions-list';

// Synthetic rows (R10).
type Row = {
  id: string;
  date: string;
  type: 'expense' | 'income' | 'refund' | 'transfer';
  status: 'confirmed' | 'pending' | 'ignored';
  currency: string;
  amount: number;
  baseAmount: number | null;
  categoryId: string | null;
} & Pick<Transaction, 'part' | 'partOfId'>;
const row = (id: string, date: string, partial: Partial<Row> = {}): Row => ({
  id,
  date,
  type: 'expense',
  status: 'confirmed',
  currency: 'INR',
  amount: 100_00,
  baseAmount: null,
  categoryId: 'food',
  ...partial,
});

describe('readListParams', () => {
  it('reads every parameter, with flags', () => {
    const p = readListParams(
      new URLSearchParams('from=2019-02-01&to=2019-02-28&kind=spending&categoryId=c&sort=amount'),
    );
    expect(p).toMatchObject({
      from: '2019-02-01',
      to: '2019-02-28',
      kind: 'spending',
      categoryId: 'c',
      sort: 'amount',
      ranged: true,
      filtered: true,
      type: '',
      txn: '',
    });
  });

  it('ignores unknown values and is unfiltered by default', () => {
    const p = readListParams(new URLSearchParams('type=bogus&kind=x&sort=weird&month=2026-12'));
    expect(p).toMatchObject({ type: '', kind: '', sort: 'date', ranged: false, filtered: false });
  });

  it('needs both ends for a range', () => {
    expect(readListParams(new URLSearchParams('from=2019-02-01')).ranged).toBe(false);
  });
});

describe('listQuery', () => {
  it('sends the month with the filters', () => {
    const p = readListParams(new URLSearchParams('accountId=a&type=transfer&q=swig'));
    expect(listQuery(p, '2026-12')).toEqual({
      month: '2026-12',
      kind: undefined,
      merchant: undefined,
      label: undefined,
      accountId: 'a',
      categoryId: undefined,
      type: 'transfer',
      q: 'swig',
    });
  });

  it('drops the month for a label or a range', () => {
    expect(listQuery(readListParams(new URLSearchParams('label=l')), '2026-12').month).toBe(
      undefined,
    );
    const ranged = listQuery(
      readListParams(new URLSearchParams('from=2019-02-01&to=2019-02-28&merchant=Swiggy')),
      '2026-12',
    );
    expect(ranged).toMatchObject({
      month: undefined,
      from: '2019-02-01',
      to: '2019-02-28',
      merchant: 'Swiggy',
    });
  });
});

describe('exportSpan', () => {
  it('names the file after the range, a label or the month', () => {
    const at = (s: string) => exportSpan(readListParams(new URLSearchParams(s)), '2026-12');
    expect(at('from=2019-02-01&to=2019-02-28')).toBe('2019-02-01_2019-02-28');
    expect(at('label=l')).toBe('label');
    expect(at('')).toBe('2026-12');
  });
});

describe('listMeasure and dayTotal', () => {
  it('adds up income for an income list, nothing for transfers and trades', () => {
    expect(listMeasure({ type: '', kind: '' })).toBe('spending');
    expect(listMeasure({ type: 'expense', kind: '' })).toBe('spending');
    expect(listMeasure({ type: 'refund', kind: '' })).toBe('spending');
    expect(listMeasure({ type: 'income', kind: '' })).toBe('income');
    expect(listMeasure({ type: '', kind: 'income' })).toBe('income');
    expect(listMeasure({ type: 'transfer', kind: '' })).toBe('none');
    expect(listMeasure({ type: 'investment', kind: '' })).toBe('none');
    expect(listMeasure({ type: 'redemption', kind: '' })).toBe('none');
  });

  it('shows net spending, net refunds, income, and nothing for zero', () => {
    const t = (spent: number, income = 0) => ({ spent, income, unconverted: 0 });
    expect(dayTotal(t(720_00), 'spending', 'INR')).toEqual({ amount: 720_00, tone: 'spent' });
    expect(dayTotal(t(-50_00), 'spending', 'INR')).toEqual({ amount: 50_00, tone: 'refund' });
    expect(dayTotal(t(0, 900_00), 'spending', 'INR')).toBeNull();
    expect(dayTotal(t(100_00, 900_00), 'income', 'INR')).toEqual({
      amount: 900_00,
      tone: 'income',
    });
    expect(dayTotal(t(100_00), 'income', 'INR')).toBeNull();
    expect(dayTotal(t(100_00), 'none', 'INR')).toBeNull();
    // Under half a rupee shows as ₹0 in whole units: no total, never "−₹0".
    expect(dayTotal(t(40), 'spending', 'INR')).toBeNull();
    expect(dayTotal(t(-49), 'spending', 'INR')).toBeNull();
    expect(dayTotal(t(50), 'spending', 'INR')).toEqual({ amount: 50, tone: 'spent' });
    expect(dayTotal(t(0, 30), 'income', 'INR')).toBeNull();
  });
});

describe('groupLedger', () => {
  it('groups days in the server order with their totals', () => {
    const groups = groupLedger(
      [
        row('a', '2017-07-11', { type: 'income', amount: 5_000_00 }),
        row('b', '2017-07-10', { amount: 450_00 }),
        row('c', '2017-07-10', { amount: 320_00 }),
        row('d', '2017-07-10', { type: 'refund', amount: 50_00 }),
        row('e', '2017-07-10', { currency: 'AED', amount: 10_00 }),
        row('f', '2017-07-09', { status: 'pending' }),
      ],
      'INR',
    );
    expect(groups.map((g) => [g.date, g.txns.map((t) => t.id)])).toEqual([
      ['2017-07-11', ['a']],
      ['2017-07-10', ['b', 'c', 'd', 'e']],
      ['2017-07-09', ['f']],
    ]);
    expect(groups[0]!.totals).toEqual({ spent: 0, income: 5_000_00, unconverted: 0 });
    expect(groups[1]!.totals).toEqual({ spent: 720_00, income: 0, unconverted: 1 });
    expect(groups[2]!.totals).toEqual({ spent: 0, income: 0, unconverted: 0 });
  });

  it('keeps one group per date even when a date comes back later', () => {
    const groups = groupLedger(
      [row('a', '2017-07-10'), row('b', '2017-07-09'), row('c', '2017-07-10')],
      'INR',
    );
    expect(groups.map((g) => g.txns.map((t) => t.id))).toEqual([['a', 'c'], ['b']]);
  });
});

describe('sortLedger', () => {
  const rows = [
    row('small', '2017-07-11', { amount: 50_00 }),
    row('aed', '2017-07-10', { currency: 'AED', amount: 100_00, baseAmount: 2_300_00 }),
    row('tie-old', '2017-07-09', { amount: 500_00 }),
    row('tie-new', '2017-07-10', { amount: 500_00 }),
  ];

  it('keeps the server order by date', () => {
    expect(sortLedger(rows, 'date').map((r) => r.id)).toEqual([
      'small',
      'aed',
      'tie-old',
      'tie-new',
    ]);
  });

  it('sorts by the base amount, largest first, ties newest first', () => {
    expect(sortLedger(rows, 'amount').map((r) => r.id)).toEqual([
      'aed',
      'tie-new',
      'tie-old',
      'small',
    ]);
  });
});

describe('an Owed balance’s list (SPEC §6.2 Owed)', () => {
  const part = (amount: number) => ({
    id: 'p',
    accountId: 'co',
    amount,
    currency: 'INR',
    baseAmount: amount,
    note: null,
  });

  it('is one only when the account filter is an Owed balance', () => {
    const accounts = [
      { id: 'bank', type: 'bank' as const },
      { id: 'co', type: 'lent' as const },
    ];
    expect(owedFilter({ accountId: 'co' }, accounts)).toBe('co');
    expect(owedFilter({ accountId: 'bank' }, accounts)).toBeUndefined();
    expect(owedFilter({ accountId: '' }, accounts)).toBeUndefined();
  });

  it('sorts a payment by its full amount, and on the balance by what it paid back', () => {
    const rows = [
      row('salary', '2017-07-10', { type: 'income', amount: 10_000_00, part: part(420_00) }),
      row('rent', '2017-07-11', { amount: 2_000_00 }),
    ];
    expect(sortLedger(rows, 'amount').map((r) => r.id)).toEqual(['salary', 'rent']);
    expect(sortLedger(rows, 'amount', 'co').map((r) => r.id)).toEqual(['rent', 'salary']);
  });

  it('day totals and the summary count the owner’s share; a linked entry nothing', () => {
    const [day] = groupLedger(
      [
        row('dinner', '2017-07-10', { amount: 300_00, part: part(200_00) }),
        row('salary', '2017-07-10', { type: 'income', amount: 10_000_00, part: part(420_00) }),
        row('linked', '2017-07-10', { type: 'refund', amount: 200_00, partOfId: 'dinner' }),
      ],
      'INR',
    );
    expect(day!.totals).toMatchObject({ spent: 100_00, income: 9_580_00 });
  });

  it('a balance’s list counts what was spent from it, not the income of a payment received', () => {
    const rows = [
      row('salary', '2017-07-10', { type: 'income', amount: 10_000_00, part: part(420_00) }),
      row('cab', '2017-07-10', { amount: 50_00 }),
      row('linked', '2017-07-10', { type: 'refund', amount: 200_00, partOfId: 'dinner' }),
    ];
    expect(listTotals(rows, 'INR', 'co')).toMatchObject({ spent: 50_00, income: 0 });
    expect(groupLedger(rows, 'INR', 'co')[0]!.totals).toMatchObject({ spent: 50_00, income: 0 });
    // Another balance's part is a payment like any other.
    expect(listTotals(rows, 'INR', 'homes').income).toBe(9_580_00);
  });
});

describe('rangeText', () => {
  it('lists the dates, the kind and the merchant', () => {
    expect(rangeText('2019-02-01', '2019-02-28', 'spending', 'Swiggy')).toBe(
      '1 Feb 2019 – 28 Feb 2019 · spending · Swiggy',
    );
    expect(rangeText('2019-02-01', '2019-02-28', '', '')).toBe('1 Feb 2019 – 28 Feb 2019');
  });
});

describe('summaryParts', () => {
  const f = (minor: number) => `₹${minor / 100}`;
  it('leaves out the parts that are zero', () => {
    expect(summaryParts({ spent: 720_00, income: 5_000_00, unconverted: 2 }, f)).toEqual([
      'Spent ₹720',
      'In ₹5000',
      '2 not converted',
    ]);
    expect(summaryParts({ spent: 0, income: 0, unconverted: 0 }, f)).toEqual([]);
    expect(summaryParts({ spent: -50_00, income: 0, unconverted: 0 }, f)).toEqual(['Refunded ₹50']);
  });
});
