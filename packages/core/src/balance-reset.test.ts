import { describe, expect, it } from 'vitest';
import {
  accountBalanceAt,
  balanceReset,
  liveBalance,
  lockedSince,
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
  const { openingChange, adjustment, start } = reset(input, target, mode);
  return {
    ...input,
    snapshots: input.snapshots.map((s) =>
      s.month === start?.month ? { ...s, corrected: start.balance } : s,
    ),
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
  const snapshotsOf = (m: string, read = liveBalance) =>
    new Map(input.snapshots.filter((s) => s.month === m).map((s) => [A, read(s)]));
  const before = addMonths(month, -1);
  const sheet = input.closes.some((c) => c.month === before && c.kind === 'snapshot_only');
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
    previousSnapshots: snapshotsOf(before),
    sheetBalances: sheet ? snapshotsOf(before, (s) => s.balance) : null,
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
      // The sheet's figure is not a check (v0.59).
      neverChecked: true,
      sheet: { month: '2026-11', balance: 5_000_00, corrected: null, flows: -200_00 },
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

  it('imported balances and adjustments are no checks; a corrected start and live ones are', () => {
    const at = (over: Partial<AccountBalanceAtInput>) => accountBalanceAt(importedAccount(over));
    const gap = (date: string) => ({ transactions: [txn({ date, isAdjustment: true })] });
    expect(at({}).neverChecked).toBe(true);
    expect(at(gap('2026-11-30')).neverChecked).toBe(true);
    // The balances the sheet starts from: the import stores them without a close row.
    const first = [
      { month: '2026-09', balance: 7_000_00 },
      { month: '2026-11', balance: 5_000_00 },
    ];
    expect(at({ snapshots: first })).toMatchObject({
      neverChecked: true,
      sheet: { month: '2026-11', balance: 5_000_00 },
    });
    for (const over of [
      gap('2026-12-02'),
      { snapshots: [{ month: '2026-12', balance: 1 }], date: '2027-01-05' },
      { closes: [imported('2026-11'), full('2026-12', 'locked')], date: '2027-01-05' },
    ]) {
      expect(at(over)).toMatchObject({ neverChecked: false, sheet: null });
    }
    const corrected = at({ snapshots: [{ month: '2026-11', balance: 5_000_00, corrected: 9 }] });
    expect(corrected).toMatchObject({
      neverChecked: false,
      anchor: { month: '2026-11', balance: 9 },
      sheet: { balance: 5_000_00, corrected: 9 },
    });
    // Before the sheet's last month its figure says nothing about the date.
    expect(at({ date: '2026-10-20' }).sheet).toBeNull();
  });
});

describe('balanceReset', () => {
  it('a right starting balance and money missing: one adjustment', () => {
    const input = ownAccount({ transactions: [txn({ isAdjustment: true }), txn()] });
    expect(reset(input, 500_00)).toEqual({
      openingChange: 0,
      start: null,
      adjustment: { type: 'expense', amount: 300_00, categoryId: UNACCOUNTED_ID },
      problem: null,
    });
    expect(reset(input, 900_00).adjustment).toMatchObject({ type: 'income', amount: 100_00 });
    expect(reset(input, 800_00)).toEqual({
      openingChange: 0,
      start: null,
      adjustment: null,
      problem: null,
    });
  });

  it('only the starting balance is off: no adjustment, and no month changes', () => {
    const input = importedAccount();
    // The bank agrees with the sheet: stored as checked.
    expect(reset(input, 4_800_00)).toEqual({
      openingChange: 5_800_00,
      start: { month: '2026-11', balance: 5_000_00, previous: null },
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
      start: null,
      adjustment: null,
      problem: null,
    });
    expect(reset(ownAccount(), 300_00)).toMatchObject({
      openingChange: 0,
      adjustment: { type: 'expense', amount: 500_00 },
    });
    const checked = ownAccount({ transactions: [txn({ isAdjustment: true })] });
    expect(() => reset(checked, 300_00, 'opening')).toThrow('checked before');
    const corrected = applied(importedAccount(), 300_00, 'opening');
    expect(() => reset(corrected, 200_00, 'opening')).toThrow('checked before');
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
        start: { month: '2026-11', balance: 5_000_00, previous: null },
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

  it('a gap not recorded yet in an open month keeps the start from changing (v0.58)', () => {
    // December's balance is in, ₹300 less than expected; the start is off by ₹5,800 as well.
    const input = importedAccount({
      date: '2027-01-05',
      snapshots: [
        { month: '2026-11', balance: 5_000_00 },
        { month: '2026-12', balance: 4_500_00 },
      ],
      closes: [imported('2026-11'), full('2026-12', 'open')],
    });
    expect(tally(input, '2026-12').accounts[0]!.unaccounted).toBe(300_00);
    expect(accountBalanceAt(input).openingBlockedBy).toBe('2026-12');
    expect(reset(input, 4_500_00).problem).toMatchObject({ month: '2026-12' });

    // Recorded at the close: the start can be corrected, and everything is right.
    const gap = txn({ date: '2026-12-31', amount: 300_00, isAdjustment: true });
    const recorded = { ...input, transactions: [...input.transactions, gap] };
    expect(reset(recorded, 4_500_00)).toEqual({
      openingChange: 5_800_00,
      start: null,
      adjustment: null,
      problem: null,
    });
    const after = applied(recorded, 4_500_00);
    expect(accountBalanceAt(after)).toMatchObject({ ledger: 4_500_00, expected: 4_500_00 });
    expect(tally(after, '2026-12').accounts[0]!.unaccounted).toBe(0);
  });

  it('5 January with December open: the start is measured at November, the rest is January’s', () => {
    const input = importedAccount({ date: '2027-01-05' });
    expect(accountBalanceAt(input)).toMatchObject({
      anchor: { month: '2026-11', balance: 5_000_00 },
      startOffset: -5_800_00,
      expected: 4_800_00,
      openingBlockedBy: null,
    });
    // The bank agrees with the sheet: stored as checked.
    expect(reset(input, 4_800_00)).toEqual({
      openingChange: 5_800_00,
      start: { month: '2026-11', balance: 5_000_00, previous: null },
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
      const mode = rand(2) === 0 ? 'opening' : 'auto';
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
      // Correcting the start: no transaction, whatever the sheet said.
      if (mode === 'opening') expect(after.transactions).toHaveLength(transactions.length);
      expect(tally(startOnly, '2026-12').totals).toMatchObject({
        countedExpense: tally(input, '2026-12').totals.countedExpense,
        income: tally(input, '2026-12').totals.income,
      });
    }
  });
});

describe('the first check of an imported account (SPEC v0.59)', () => {
  it('corrects the start, so December opens and closes right, and records nothing', () => {
    // The sheet had ₹5,000 at the end of November; the bank ₹4,100 on 20 December.
    const input = importedAccount();
    expect(reset(input, 4_100_00, 'opening')).toEqual({
      openingChange: 5_100_00,
      start: { month: '2026-11', balance: 4_300_00, previous: null },
      adjustment: null,
      problem: null,
    });
    const after = applied(input, 4_100_00, 'opening');
    const december = tally(after, '2026-12');
    expect(december.accounts[0]).toMatchObject({
      opening: 4_300_00,
      expected: 4_100_00,
      startCorrected: -700_00,
    });
    expect(december.totals).toMatchObject({
      income: 0,
      countedExpense: 200_00,
      unaccountedSpend: 0,
      startCorrected: -700_00,
    });
    expect(accountBalanceAt(after)).toMatchObject({ neverChecked: false, startOffset: 0 });
  });

  it('“Record as unaccounted” keeps the sheet’s figure', () => {
    expect(reset(importedAccount(), 4_100_00)).toMatchObject({
      openingChange: 5_800_00,
      start: null,
      adjustment: { type: 'expense', amount: 700_00 },
    });
  });

  it('a later reset is unaccounted, in December and in January', () => {
    const after = applied(importedAccount(), 4_100_00, 'opening');
    expect(reset(after, 4_000_00)).toMatchObject({
      openingChange: 0,
      start: null,
      adjustment: { type: 'expense', amount: 100_00 },
    });
    const january = { ...after, date: '2027-01-08' };
    expect(accountBalanceAt(january).anchor).toEqual({ month: '2026-11', balance: 4_300_00 });
    expect(reset(january, 4_050_00)).toMatchObject({
      openingChange: 0,
      adjustment: { type: 'expense', amount: 50_00 },
    });
  });

  it('on the sheet’s last days it sets the same start, again while no live month checked it', () => {
    const input = importedAccount({ date: '2026-11-30' });
    const after = applied(input, 4_300_00);
    expect(after.snapshots).toEqual([{ month: '2026-11', balance: 5_000_00, corrected: 4_300_00 }]);
    expect(tally(after, '2026-12').accounts[0]!.expected).toBe(4_100_00);
    expect(reset(after, 4_400_00)).toMatchObject({
      openingChange: 100_00,
      start: { month: '2026-11', balance: 4_400_00, previous: 4_300_00 },
    });
    // Nothing to do twice.
    expect(reset(after, 4_300_00)).toMatchObject({ openingChange: 0, start: null });
    const live = { ...after, snapshots: [...after.snapshots, { month: '2026-12', balance: 1 }] };
    expect(reset(live, 4_400_00)).toMatchObject({ openingChange: 100_00, start: null });
  });

  it('a right ledger with a wrong sheet still needs the start (random ledgers)', () => {
    let seed = 11;
    const rand = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    for (let i = 0; i < 200; i++) {
      const input = importedAccount({
        account: { id: A, openingBalance: rand(9_000_00), openingDate: '2026-10-01' },
        transactions: Array.from({ length: rand(10) }, () =>
          txn({
            type: rand(2) ? 'expense' : 'income',
            date: `2026-${10 + rand(3)}-${String(1 + rand(28)).padStart(2, '0')}`,
            amount: 1 + rand(900_00),
          }),
        ),
        snapshots: [{ month: '2026-11', balance: rand(9_000_00) - 2_000_00 }],
      });
      const { ledger } = accountBalanceAt(input);
      const target = rand(3) === 0 ? ledger : rand(9_000_00) - 3_000_00;
      const after = applied(input, target, 'opening');
      expect(after.transactions).toEqual(input.transactions);
      expect(accountBalanceAt(after)).toMatchObject({ ledger: target, expected: target });
      const [before, now] = [tally(input, '2026-12'), tally(after, '2026-12')];
      const closed = {
        ...after,
        snapshots: [
          ...after.snapshots,
          { month: '2026-12', balance: accountBalanceAt({ ...after, date: '2026-12-31' }).ledger },
        ],
      };
      expect(tally(closed, '2026-12').accounts[0]!.unaccounted).toBe(0);
      expect(now.totals).toMatchObject({
        income: before.totals.income,
        countedExpense: before.totals.countedExpense,
        unaccountedSpend: 0,
      });
    }
  });

  it('a lock since then is found from the first live month on', () => {
    const closes = [imported('2026-11'), full('2027-01', 'locked'), full('2026-12', 'open')];
    expect(lockedSince(closes, '2026-12')).toBe('2027-01');
    expect(lockedSince(closes, '2027-02')).toBeNull();
  });
});
