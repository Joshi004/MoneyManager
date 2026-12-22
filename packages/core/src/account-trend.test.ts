import { describe, expect, it } from 'vitest';
import { balanceTrend, monthEndBalances } from './account-trend';
import { acct, txn } from './test-helpers';

// SPEC §6.1 (v0.40), UX_PLAN U10. Synthetic accounts and transactions.
describe('monthEndBalances', () => {
  const bank = acct('bank', 10_000_00, '2026-09-15');
  const months = ['2026-08', '2026-09', '2026-10', '2026-11'];

  it('adds each month’s transactions up to its last day, from the opening date', () => {
    const txns = [
      txn({ type: 'income', accountId: 'bank', amount: 5_000_00, date: '2026-09-30' }),
      txn({ type: 'expense', accountId: 'bank', amount: 1_000_00, date: '2026-10-01' }),
      txn({ type: 'expense', accountId: 'bank', amount: 500_00, date: '2026-10-31' }),
      // Before the opening date: not counted (the API rejects these anyway).
      txn({ type: 'income', accountId: 'bank', amount: 99_00, date: '2026-09-14' }),
    ];
    expect(monthEndBalances(bank, txns, months)).toEqual([
      { month: '2026-08', balance: null },
      { month: '2026-09', balance: 15_000_00 },
      { month: '2026-10', balance: 13_500_00 },
      { month: '2026-11', balance: 13_500_00 },
    ]);
  });

  it('counts a transfer on the other side, and ignores pending and deleted rows', () => {
    const txns = [
      txn({
        type: 'transfer',
        accountId: 'other',
        counterAccountId: 'bank',
        amount: 100_00,
        counterAmount: 90_00,
        date: '2026-11-02',
      }),
      txn({
        type: 'expense',
        accountId: 'bank',
        amount: 7_00,
        date: '2026-10-02',
        status: 'pending',
      }),
      txn({
        type: 'expense',
        accountId: 'bank',
        amount: 8_00,
        date: '2026-10-03',
        deletedAt: '2026-10-04T00:00:00.000Z',
      }),
      txn({ type: 'expense', accountId: 'unrelated', amount: 9_00, date: '2026-10-05' }),
    ];
    expect(monthEndBalances(bank, txns, months).map((m) => m.balance)).toEqual([
      null,
      10_000_00,
      10_000_00,
      10_090_00,
    ]);
  });

  it('opens mid-month: that month counts; months before are null', () => {
    const card = acct('card', -2_000_00, '2026-10-20');
    const txns = [
      txn({ type: 'expense', accountId: 'card', amount: 300_00, date: '2026-10-25' }),
      txn({
        type: 'transfer',
        accountId: 'bank',
        counterAccountId: 'card',
        amount: 2_300_00,
        date: '2026-11-10',
      }),
      txn({ type: 'expense', accountId: 'card', amount: 100_00, date: '2026-11-11' }),
    ];
    expect(monthEndBalances(card, txns, months)).toEqual([
      { month: '2026-08', balance: null },
      { month: '2026-09', balance: null },
      { month: '2026-10', balance: -2_300_00 },
      // Paid off, then a new spend.
      { month: '2026-11', balance: -100_00 },
    ]);
  });
});

describe('balanceTrend', () => {
  const months = ['2026-09', '2026-10', '2026-11', '2026-12'];

  it('takes the closed figure first, else the ledger; the current month is today', () => {
    const trend = balanceTrend(
      {
        points: [{ month: '2026-10', balance: 12_000_00 }],
        ledger: [
          { month: '2026-10', balance: 11_000_00 },
          { month: '2026-11', balance: 13_000_00 },
          { month: '2026-12', balance: 14_000_00 },
        ],
        today: 15_000_00,
      },
      months,
      '2026-12',
    );
    expect(trend).toEqual([
      { month: '2026-09', balance: null, source: null },
      { month: '2026-10', balance: 12_000_00, source: 'closed' },
      { month: '2026-11', balance: 13_000_00, source: 'ledger' },
      { month: '2026-12', balance: 15_000_00, source: 'today' },
    ]);
  });

  it('keeps a closed month from before the account opened (imported history)', () => {
    const trend = balanceTrend(
      { points: [{ month: '2026-09', balance: 5_00 }], ledger: [], today: -40_00 },
      months,
      '2026-12',
    );
    expect(trend.map((p) => [p.balance, p.source])).toEqual([
      [5_00, 'closed'],
      [null, null],
      [null, null],
      [-40_00, 'today'],
    ]);
  });
});
