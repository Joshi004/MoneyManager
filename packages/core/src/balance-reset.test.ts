import { describe, expect, it } from 'vitest';
import {
  accountBalanceAt,
  balanceReset,
  openingBlocker,
  type AccountBalanceAtInput,
  type MonthState,
  type ResetTransaction,
} from './balance-reset';
import { STARTER_CATEGORIES, UNACCOUNTED_ID, VALUE_CHANGE_ID } from './categories';
import type { AccountType } from './schemas';
import type { ResetMode } from './statements';
import { addMonths } from './dates';
import { computeTally, type MonthTally } from './tally';

// Phase 11e (SPEC §6.1, v0.54). Synthetic data only; December 2026 is the open month.
const A = 'account-a';
const DATE = '2026-12-20';
const categories = STARTER_CATEGORIES.map(({ id, name, parentId }) => ({ id, name, parentId }));

let n = 0;
function txn(over: Partial<ResetTransaction> = {}): ResetTransaction {
  return {
    id: `t${++n}`,
    type: 'expense',
    status: 'confirmed',
    date: '2026-12-10',
    accountId: A,
    counterAccountId: null,
    amount: 100_00,
    counterAmount: null,
    deletedAt: null,
    note: null,
    isAdjustment: false,
    ...over,
  };
}
const imported = (month: string): MonthState => ({
  month,
  status: 'locked',
  kind: 'snapshot_only',
});
const full = (month: string, status: 'open' | 'locked'): MonthState => ({
  month,
  status,
  kind: 'full',
});

/** An imported account: opening balance 0, ₹800 of expenses in November, closed at ₹5,000. */
const importedAccount = (over: Partial<AccountBalanceAtInput> = {}): AccountBalanceAtInput => ({
  account: { id: A, openingBalance: 0, openingDate: '2026-10-01' },
  transactions: [txn({ date: '2026-11-12', amount: 800_00 }), txn({ amount: 200_00 })],
  snapshots: [{ month: '2026-11', balance: 5_000_00 }],
  closes: [imported('2026-10'), imported('2026-11')],
  date: DATE,
  ...over,
});
/** An account of the app's own: opened in December with ₹1,000. */
const ownAccount = (over: Partial<AccountBalanceAtInput> = {}): AccountBalanceAtInput => ({
  account: { id: A, openingBalance: 1_000_00, openingDate: '2026-12-01' },
  transactions: [txn({ amount: 200_00 })],
  snapshots: [],
  closes: [],
  date: DATE,
  ...over,
});

function reset(
  input: AccountBalanceAtInput,
  target: number,
  mode: ResetMode = 'auto',
  accountType: AccountType = 'bank',
) {
  return balanceReset({ accountType, at: accountBalanceAt(input), target, mode });
}

/** The input once the reset is saved. */
function applied(
  input: AccountBalanceAtInput,
  target: number,
  mode: ResetMode = 'auto',
): AccountBalanceAtInput {
  const { openingChange, adjustment } = reset(input, target, mode);
  return {
    ...input,
    account: {
      ...input.account,
      openingBalance: input.account.openingBalance + openingChange,
    },
    transactions: adjustment
      ? [
          ...input.transactions,
          txn({
            type: adjustment.type,
            amount: adjustment.amount,
            date: input.date,
            isAdjustment: true,
          }),
        ]
      : input.transactions,
  };
}

function tally(input: AccountBalanceAtInput, month: string): MonthTally {
  const snapshotsOf = (m: string) =>
    new Map(input.snapshots.filter((s) => s.month === m).map((s) => [A, s.balance]));
  return computeTally({
    month,
    baseCurrency: 'INR',
    accounts: [
      {
        ...input.account,
        name: 'A',
        type: 'bank',
        currency: 'INR',
        status: 'active',
        closedOn: null,
      },
    ],
    transactions: input.transactions.map((t) => ({
      ...t,
      currency: 'INR',
      categoryId: t.isAdjustment ? UNACCOUNTED_ID : null,
      baseAmount: t.amount,
      counterBaseAmount: null,
    })),
    categories,
    previousSnapshots: snapshotsOf(addMonths(month, -1)),
    snapshots: snapshotsOf(month),
    closingRates: {},
    openingRates: {},
    previous: null,
  });
}

describe('accountBalanceAt', () => {
  it('splits the ledger into the starting offset and what the tally expects', () => {
    const at = accountBalanceAt(importedAccount());
    expect(at).toMatchObject({
      ledger: -1_000_00,
      startOffset: -5_800_00,
      expected: 4_800_00,
      anchor: { month: '2026-11', balance: 5_000_00 },
      neverChecked: false,
      month: 'open',
      openingBlockedBy: null,
      laterCount: 0,
      adjustments: [],
    });
    const december = tally(importedAccount(), '2026-12').accounts[0]!;
    expect(at.expected).toBe(december.expected);
  });

  it('counts only confirmed, live transactions, up to the date', () => {
    const at = accountBalanceAt(
      ownAccount({
        transactions: [
          txn({ date: DATE, amount: 100_00 }),
          txn({ date: '2026-12-21', amount: 5_00 }),
          txn({ status: 'pending' }),
          txn({ deletedAt: '2026-12-20T00:00:00.000Z' }),
          txn({ type: 'transfer', accountId: 'other', counterAccountId: A, amount: 50_00 }),
        ],
      }),
    );
    expect(at).toMatchObject({ ledger: 950_00, expected: 950_00, startOffset: 0, laterCount: 1 });
    expect(at.neverChecked).toBe(true);
  });

  it('lists the adjustments after the anchor month up to the date, newest first', () => {
    const at = accountBalanceAt(
      importedAccount({
        transactions: [
          txn({ id: 'nov', date: '2026-11-30', isAdjustment: true }),
          txn({ id: 'early', date: '2026-12-02', isAdjustment: true, note: 'Cash' }),
          txn({ id: 'late', date: '2026-12-15', type: 'income', isAdjustment: true }),
          txn({ id: 'after', date: '2026-12-25', isAdjustment: true }),
        ],
      }),
    );
    expect(at.adjustments).toEqual([
      { id: 'late', date: '2026-12-15', effect: 100_00, note: null },
      { id: 'early', date: '2026-12-02', effect: -100_00, note: 'Cash' },
    ]);
  });

  it('never checked: no actual balance, no adjustment, no locked live month of the account', () => {
    const never = (over: Partial<AccountBalanceAtInput>) =>
      accountBalanceAt(ownAccount(over)).neverChecked;
    expect(never({})).toBe(true);
    expect(never({ closes: [imported('2026-11')] })).toBe(true);
    // Locked before the account was opened: nothing of it was checked.
    expect(never({ closes: [full('2026-11', 'locked')] })).toBe(true);
    expect(never({ closes: [full('2026-12', 'locked')] })).toBe(false);
    expect(never({ snapshots: [{ month: '2026-12', balance: 0 }] })).toBe(false);
    expect(never({ transactions: [txn({ isAdjustment: true })] })).toBe(false);
  });
});

describe('balanceReset', () => {
  it('a right starting balance and money missing: one adjustment', () => {
    const input = ownAccount({ transactions: [txn({ isAdjustment: true }), txn()] });
    expect(reset(input, 500_00)).toEqual({
      openingChange: 0,
      adjustment: { type: 'expense', amount: 300_00, categoryId: UNACCOUNTED_ID },
      problem: null,
    });
    expect(reset(input, 900_00).adjustment).toMatchObject({ type: 'income', amount: 100_00 });
    expect(reset(input, 800_00)).toEqual({ openingChange: 0, adjustment: null, problem: null });
  });

  it('only the starting balance is off: no adjustment, and no month changes', () => {
    const input = importedAccount();
    expect(reset(input, 4_800_00)).toEqual({
      openingChange: 5_800_00,
      adjustment: null,
      problem: null,
    });
    const after = applied(input, 4_800_00);
    expect(accountBalanceAt(after)).toMatchObject({ ledger: 4_800_00, startOffset: 0 });
    expect(tally(after, '2026-12')).toEqual(tally(input, '2026-12'));
  });

  it('both: the start is corrected, the rest is unaccounted', () => {
    expect(reset(importedAccount(), 4_500_00)).toMatchObject({
      openingChange: 5_800_00,
      adjustment: { type: 'expense', amount: 300_00 },
    });
  });

  it('never checked: the owner chooses the starting balance or unaccounted', () => {
    expect(reset(ownAccount(), 300_00, 'opening')).toEqual({
      openingChange: -500_00,
      adjustment: null,
      problem: null,
    });
    expect(reset(ownAccount(), 300_00)).toMatchObject({
      openingChange: 0,
      adjustment: { type: 'expense', amount: 500_00 },
    });
    expect(() => reset(importedAccount(), 300_00, 'opening')).toThrow('checked before');
  });

  it('a card in debt: more owed is spending', () => {
    const card = ownAccount({
      account: { id: A, openingBalance: -2_000_00, openingDate: '2026-12-01' },
    });
    expect(reset(card, -2_500_00, 'auto', 'credit_card').adjustment).toEqual({
      type: 'expense',
      amount: 300_00,
      categoryId: UNACCOUNTED_ID,
    });
  });

  it('an `other` account: the rest is a value change', () => {
    expect(reset(ownAccount(), 900_00, 'auto', 'other').adjustment).toEqual({
      type: 'income',
      amount: 100_00,
      categoryId: VALUE_CHANGE_ID,
    });
  });

  it('in an imported month only the starting balance, whatever the mode', () => {
    const input = importedAccount({ date: '2026-11-30' });
    for (const mode of ['auto', 'opening'] as const) {
      expect(reset(input, 5_000_00, mode)).toEqual({
        openingChange: 5_800_00,
        adjustment: null,
        problem: null,
      });
    }
  });

  it('a locked live month refuses its own dates, and names itself', () => {
    const locked = ownAccount({ closes: [full('2026-12', 'locked')] });
    expect(reset(locked, 0).problem).toMatchObject({ month: '2026-12' });
    expect(reset(locked, 0).problem?.message).toContain('December 2026 is locked');
  });

  it('a locked live month blocks a corrected start only if it opens from the opening balance', () => {
    const live = {
      account: { id: A, openingBalance: 0, openingDate: '2026-11-01' },
      snapshots: [{ month: '2026-11', balance: 5_000_00 }],
      closes: [full('2026-11', 'locked')],
    };
    const blocked = importedAccount(live);
    expect(accountBalanceAt(blocked).openingBlockedBy).toBe('2026-11');
    expect(reset(blocked, 4_800_00).problem).toMatchObject({ month: '2026-11' });
    // With October's actual balance, November opens from that instead.
    const anchored = importedAccount({
      ...live,
      account: { id: A, openingBalance: 0, openingDate: '2026-10-01' },
      snapshots: [...live.snapshots, { month: '2026-10', balance: 5_800_00 }],
      closes: [imported('2026-10'), ...live.closes],
    });
    expect(reset(anchored, 4_800_00)).toMatchObject({ openingChange: 5_800_00, problem: null });
    // Only the adjustment: nothing to block.
    const right = importedAccount({
      ...live,
      account: { id: A, openingBalance: 5_800_00, openingDate: '2026-11-01' },
    });
    expect(reset(right, 4_500_00)).toMatchObject({ openingChange: 0, problem: null });
  });

  it("an open live month's own gap can't be hidden in the starting balance", () => {
    const input = importedAccount({
      account: { id: A, openingBalance: 5_900_00, openingDate: '2026-11-01' },
      closes: [full('2026-11', 'open')],
    });
    expect(tally(input, '2026-11').accounts[0]!.unaccounted).toBe(100_00);
    expect(reset(input, 4_800_00).problem).toMatchObject({ month: '2026-11' });
    expect(openingBlocker(input)).toBeNull();
  });

  it('5 January with December open: the start is measured at November, the rest is January’s', () => {
    const input = importedAccount({ date: '2027-01-05' });
    expect(accountBalanceAt(input)).toMatchObject({
      anchor: { month: '2026-11', balance: 5_000_00 },
      startOffset: -5_800_00,
      expected: 4_800_00,
      openingBlockedBy: null,
    });
    expect(reset(input, 4_800_00)).toEqual({
      openingChange: 5_800_00,
      adjustment: null,
      problem: null,
    });
    expect(reset(input, 4_500_00)).toMatchObject({
      openingChange: 5_800_00,
      adjustment: { type: 'expense', amount: 300_00 },
    });
    const after = applied(input, 4_500_00);
    // December opens from November's actual balance either way; January opens right only now.
    expect(tally(after, '2026-12')).toEqual(tally(input, '2026-12'));
    expect(tally(input, '2027-01').accounts[0]!.opening).toBe(-1_000_00);
    expect(tally(after, '2027-01').accounts[0]!).toMatchObject({
      opening: 4_800_00,
      expected: 4_500_00,
    });
  });

  it('takes the latest actual balance before the month, never one in it or later', () => {
    const snapshots = [
      { month: '2027-01', balance: 1 },
      { month: '2026-11', balance: 2 },
      { month: '2026-12', balance: 3 },
      { month: '2027-02', balance: 4 },
    ];
    expect(accountBalanceAt(importedAccount({ snapshots, date: '2027-01-05' })).anchor).toEqual({
      month: '2026-12',
      balance: 3,
    });
  });

  it('an older anchor: a locked month after it that opens from the start still blocks', () => {
    const input = importedAccount({ date: '2027-02-05' });
    const locked = (month: string) => ({
      ...input,
      closes: [...input.closes, full(month, 'locked')],
    });
    // December opens from November's actual balance, January from the opening balance.
    expect(reset(locked('2026-12'), 4_800_00).problem).toBeNull();
    expect(reset(locked('2027-01'), 4_800_00).problem).toMatchObject({ month: '2027-01' });
    // An open month in between has no actual balance, so no gap to hide.
    const open = { ...input, closes: [...input.closes, full('2027-01', 'open')] };
    expect(reset(open, 4_800_00).problem).toBeNull();
    // November live and open, with its own gap: still protected from January.
    const gap = importedAccount({
      account: { id: A, openingBalance: 5_900_00, openingDate: '2026-11-01' },
      closes: [full('2026-11', 'open')],
      date: '2027-01-05',
    });
    expect(reset(gap, 4_800_00).problem).toMatchObject({ month: '2026-11' });
  });

  it('afterwards the ledger and the expected balance are the target (random ledgers)', () => {
    let seed = 7;
    const rand = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    for (let i = 0; i < 300; i++) {
      const transactions = Array.from({ length: rand(12) }, () =>
        txn({
          type: (['expense', 'income', 'refund', 'transfer'] as const)[rand(4)]!,
          date: `2026-${10 + rand(3)}-${String(1 + rand(28)).padStart(2, '0')}`,
          amount: 1 + rand(900_00),
        }),
      );
      const checked = rand(3) > 0;
      const anchorMonth = rand(2) === 0 ? '2026-10' : '2026-11';
      const input = importedAccount({
        account: { id: A, openingBalance: rand(2_000_00) - 1_000_00, openingDate: '2026-10-01' },
        transactions,
        snapshots: checked ? [{ month: anchorMonth, balance: rand(9_000_00) - 2_000_00 }] : [],
        date: `2026-12-${String(1 + rand(31)).padStart(2, '0')}`,
      });
      const target = rand(9_000_00) - 3_000_00;
      const mode = !checked && rand(2) === 0 ? 'opening' : 'auto';
      const after = applied(input, target, mode);
      expect(accountBalanceAt(after)).toMatchObject({
        ledger: target,
        expected: target,
        startOffset: 0,
      });
      const upTo = (x: AccountBalanceAtInput) => ({
        ...x,
        transactions: x.transactions.filter((t) => t.date <= input.date),
      });
      expect(tally(upTo(after), '2026-12').accounts[0]!.expected).toBe(target);
      // The starting part alone changes no figure.
      const { openingChange } = reset(input, target, mode);
      const startOnly = {
        ...input,
        account: {
          ...input.account,
          openingBalance: input.account.openingBalance + openingChange,
        },
      };
      const next = addMonths(anchorMonth, 1);
      if (checked) expect(tally(startOnly, next)).toEqual(tally(input, next));
      expect(tally(startOnly, '2026-12').totals).toMatchObject({
        countedExpense: tally(input, '2026-12').totals.countedExpense,
        income: tally(input, '2026-12').totals.income,
      });
    }
  });
});
