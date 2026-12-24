import { describe, expect, it } from 'vitest';
import { DIVIDEND_ID, SALARY_ID, STARTER_CATEGORIES, UNACCOUNTED_ID } from './categories';
import { decimalToScaled } from './fx';
import {
  computeTally,
  foreignCurrencies,
  gapAdjustment,
  lockBlockers,
  normalizeStoredTally,
  type MonthTally,
  type TallyAccount,
  type TallyInput,
  type TallyTransaction,
} from './tally';

// Synthetic data only. Amounts are minor units (₹1 = 100).
const M = '2026-11';
const seedCategoryId = (name: string) => STARTER_CATEGORIES.find((c) => c.name === name)!.id;
const FOOD = seedCategoryId('Food');
const categories = STARTER_CATEGORIES.map(({ id, name, parentId }) => ({ id, name, parentId }));
const rate = (r: string) => decimalToScaled(r);

function account(
  id: string,
  type: TallyAccount['type'] = 'bank',
  openingBalance = 0,
  over: Partial<TallyAccount> = {},
): TallyAccount {
  return {
    id,
    name: id.toUpperCase(),
    type,
    currency: 'INR',
    openingBalance,
    openingDate: '2026-01-01',
    status: 'active',
    closedOn: null,
    ...over,
  };
}

function t(
  p: Partial<TallyTransaction> & Pick<TallyTransaction, 'type' | 'accountId' | 'amount'>,
): TallyTransaction {
  const currency = p.currency ?? 'INR';
  return {
    status: 'confirmed',
    date: `${M}-10`,
    counterAccountId: null,
    counterAmount: p.type === 'transfer' ? p.amount : null,
    categoryId: p.type === 'transfer' ? null : FOOD,
    baseAmount: currency === 'INR' ? p.amount : null,
    counterBaseAmount: p.type === 'transfer' && currency === 'INR' ? p.amount : null,
    deletedAt: null,
    ...p,
    currency,
  };
}

function tally(over: Partial<TallyInput>) {
  return computeTally({
    month: M,
    baseCurrency: 'INR',
    accounts: [],
    transactions: [],
    categories,
    previousSnapshots: new Map(),
    snapshots: new Map(),
    closingRates: {},
    openingRates: {},
    previous: null,
    ...over,
  });
}

/** Actual balances equal to the expected ones, so only the effect under test shows. */
function matching(input: Partial<TallyInput>) {
  const draft = tally(input);
  return tally({
    ...input,
    snapshots: new Map(draft.accounts.map((r) => [r.accountId, r.expected])),
  });
}

describe('computeTally: legacy metrics', () => {
  it('reproduces an old-sheet-style row (Total Reduction 20,000; Deficit −10,000)', () => {
    // Like the sheet's first rows: nothing recorded as spent, so the 10,000 is unexplained.
    const result = tally({
      accounts: [account('pnb'), account('investments', 'other')],
      previousSnapshots: new Map([['pnb', 400_000_00]]),
      transactions: [
        t({ type: 'income', accountId: 'pnb', amount: 85_000_00, categoryId: SALARY_ID }),
        t({
          type: 'transfer',
          accountId: 'pnb',
          counterAccountId: 'investments',
          amount: 10_000_00,
        }),
      ],
      snapshots: new Map([
        ['pnb', 465_000_00],
        ['investments', 10_000_00],
      ]),
      previous: { legacyTotalCash: 400_000_00, assetValue: 0 },
    });
    expect(result.legacy).toMatchObject({
      previousTotalCash: 400_000_00,
      totalCash: 465_000_00,
      fixedIncome: 85_000_00,
      otherIncome: 0,
      totalReduction: 20_000_00,
      invested: 10_000_00,
      deficit: -10_000_00,
      assetValue: 10_000_00,
      cashAssetEq: 475_000_00,
      realizedPassiveIncome: 0,
      marketGain: 0,
    });
    // 400,000 + 85,000 − 465,000 = 20,000 implied outflow; − 10,000 invested = 10,000 spent.
    expect(result.totals).toMatchObject({
      impliedOutflow: 20_000_00,
      netInvested: 10_000_00,
      impliedSpend: 10_000_00,
      countedExpense: 0,
      unaccountedSpend: 10_000_00,
    });
  });

  it('counts recorded expenses in the Deficit (Invested + Counted expense − Total Reduction)', () => {
    const result = tally({
      accounts: [account('pnb'), account('investments', 'other')],
      previousSnapshots: new Map([['pnb', 400_000_00]]),
      transactions: [
        t({ type: 'income', accountId: 'pnb', amount: 85_000_00, categoryId: SALARY_ID }),
        t({
          type: 'transfer',
          accountId: 'pnb',
          counterAccountId: 'investments',
          amount: 10_000_00,
        }),
        t({ type: 'expense', accountId: 'pnb', amount: 6_000_00 }),
      ],
      snapshots: new Map([
        ['pnb', 465_000_00],
        ['investments', 10_000_00],
      ]),
      previous: { legacyTotalCash: 400_000_00, assetValue: 0 },
    });
    // 10,000 + 6,000 − 20,000 = −4,000: the part of the outflow nobody explained.
    expect(result.legacy.deficit).toBe(-4_000_00);
    expect(result.totals.unaccountedSpend).toBe(4_000_00);
    expect(result.legacy.deficit).toBe(result.totals.fxEffect - result.totals.unaccountedSpend);
  });

  it('is 0 for a plain month where everything is recorded', () => {
    const result = matching({
      accounts: [account('hdfc', 'bank', 10_000_00)],
      transactions: [
        t({ type: 'income', accountId: 'hdfc', amount: 5_000_00, categoryId: SALARY_ID }),
        t({ type: 'expense', accountId: 'hdfc', amount: 2_000_00 }),
      ],
    });
    expect(result.legacy).toMatchObject({
      previousTotalCash: 10_000_00,
      totalCash: 13_000_00,
      fixedIncome: 5_000_00,
      totalReduction: 2_000_00,
      deficit: 0,
    });
  });

  it('takes the previous Total Cash from opening balances when the previous month has no close', () => {
    const result = matching({
      accounts: [account('pnb', 'bank', 1_000_00), account('card', 'credit_card', -500_00)],
    });
    expect(result.legacy.previousTotalCash).toBe(500_00); // card debt included (SPEC v0.7)
    expect(result.totals.openingTotalCash).toBe(500_00);
    expect(result.legacy.totalCash).toBe(500_00);
  });

  it('counts realized passive income from Interest and Dividend, and the running Asset Value', () => {
    const result = matching({
      accounts: [account('hdfc'), account('investments', 'other')],
      transactions: [
        t({
          type: 'income',
          accountId: 'hdfc',
          amount: 100_00,
          categoryId: seedCategoryId('Interest'),
        }),
        t({ type: 'income', accountId: 'hdfc', amount: 50_00, categoryId: DIVIDEND_ID }),
        t({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'investments', amount: 30_00 }),
      ],
      previous: { legacyTotalCash: 0, assetValue: 1_000_00 },
    });
    expect(result.legacy.realizedPassiveIncome).toBe(150_00);
    expect(result.legacy.otherIncome).toBe(150_00);
    expect(result.legacy.assetValue).toBe(1_030_00);
    expect(result.legacy.marketGain).toBe(0); // until Phases 7–8 value holdings
  });

  it('includes credit-card debt in the legacy Total Cash', () => {
    const result = matching({
      accounts: [account('hdfc', 'bank', 50_000_00), account('card', 'credit_card', -5_000_00)],
      transactions: [t({ type: 'expense', accountId: 'card', amount: 3_000_00 })],
      previous: { legacyTotalCash: 45_000_00, assetValue: 0 },
    });
    expect(result.legacy).toMatchObject({
      previousTotalCash: 45_000_00,
      totalCash: 42_000_00,
      totalReduction: 3_000_00,
      deficit: 0,
    });
  });

  it('reads a tally stored before SPEC v0.7 (one passive income figure)', () => {
    const current = matching({ accounts: [account('hdfc', 'bank', 1_000_00)] });
    const { realizedPassiveIncome: _r, marketGain: _m, ...rest } = current.legacy;
    const old = { ...current, legacy: { ...rest, passiveIncome: 70_00 } } as unknown as MonthTally;
    const read = normalizeStoredTally(old);
    expect(read.legacy.realizedPassiveIncome).toBe(70_00);
    expect(read.legacy.marketGain).toBe(0);
    expect('passiveIncome' in read.legacy).toBe(false);
    expect(normalizeStoredTally(current)).toBe(current);
  });
});

describe('computeTally: per-account gaps', () => {
  const accounts = [account('hdfc', 'bank', 100_000_00)];
  const spends = [t({ type: 'expense', accountId: 'hdfc', amount: 2_000_00 })];

  it('shows ₹500 unaccounted on HDFC and overall when its actual balance is ₹500 lower', () => {
    const result = tally({
      accounts,
      transactions: spends,
      snapshots: new Map([['hdfc', 97_500_00]]),
    });
    const hdfc = result.accounts[0]!;
    expect(hdfc).toMatchObject({ opening: 100_000_00, flows: -2_000_00, expected: 98_000_00 });
    expect(hdfc.unaccounted).toBe(500_00);
    expect(hdfc.unaccountedBase).toBe(500_00);
    expect(result.totals.unaccountedSpend).toBe(500_00);
  });

  it('brings both gaps to 0 once the gap is recorded as Unaccounted', () => {
    const adjustment = gapAdjustment(500_00)!;
    const result = tally({
      accounts,
      transactions: [
        ...spends,
        t({ ...adjustment, accountId: 'hdfc', date: `${M}-30`, categoryId: UNACCOUNTED_ID }),
      ],
      snapshots: new Map([['hdfc', 97_500_00]]),
    });
    expect(result.accounts[0]!.unaccounted).toBe(0);
    expect(result.totals.unaccountedSpend).toBe(0);
    expect(result.totals.countedExpense).toBe(2_500_00);
    expect(result.spendingByCategory).toContainEqual({
      categoryId: UNACCOUNTED_ID,
      name: 'Unaccounted',
      amount: 500_00,
    });
  });

  it('uses the previous snapshot as the opening balance when there is one', () => {
    const result = matching({
      accounts,
      transactions: [
        t({ type: 'expense', accountId: 'hdfc', amount: 1_000_00, date: '2026-10-05' }),
      ],
      previousSnapshots: new Map([['hdfc', 98_800_00]]),
    });
    expect(result.accounts[0]).toMatchObject({ opening: 98_800_00, openingSource: 'snapshot' });
    const computed = matching({
      accounts,
      transactions: [
        t({ type: 'expense', accountId: 'hdfc', amount: 1_000_00, date: '2026-10-05' }),
      ],
    });
    expect(computed.accounts[0]).toMatchObject({ opening: 99_000_00, openingSource: 'computed' });
  });

  it('decides which accounts belong to the month', () => {
    const result = tally({
      accounts: [
        account('new', 'bank', 5_000_00, { openingDate: `${M}-15` }),
        account('later', 'bank', 1_00, { openingDate: '2026-12-01' }),
        account('gone', 'bank', 0, { status: 'closed', closedOn: '2026-10-20' }),
        account('closing', 'bank', 0, { status: 'closed', closedOn: `${M}-20` }),
      ],
    });
    expect(result.accounts.map((r) => r.accountId)).toEqual(['new', 'closing']);
    expect(result.accounts[0]).toMatchObject({ opening: 5_000_00, openAtMonthEnd: true });
    expect(result.accounts[1]!.openAtMonthEnd).toBe(false);
    expect(result.missingSnapshots).toEqual(['new']);
  });

  it('ignores pending, deleted and later transactions', () => {
    const result = matching({
      accounts,
      transactions: [
        t({ type: 'expense', accountId: 'hdfc', amount: 1_00, status: 'pending' }),
        t({ type: 'expense', accountId: 'hdfc', amount: 2_00, deletedAt: '2026-11-11T00:00:00Z' }),
        t({ type: 'expense', accountId: 'hdfc', amount: 3_00, date: '2026-12-01' }),
      ],
    });
    expect(result.accounts[0]!.expected).toBe(100_000_00);
    expect(result.totals.countedExpense).toBe(0);
  });
});

describe('computeTally: transfers', () => {
  it('treats credit-card spends as spending and card payments as neutral', () => {
    const result = matching({
      accounts: [account('hdfc', 'bank', 50_000_00), account('card', 'credit_card', -5_000_00)],
      transactions: [
        t({ type: 'expense', accountId: 'card', amount: 3_000_00 }),
        t({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'card', amount: 5_000_00 }),
      ],
    });
    expect(result.accounts.find((r) => r.accountId === 'card')!.expected).toBe(-3_000_00);
    expect(result.totals).toMatchObject({
      openingTotalCash: 45_000_00,
      closingTotalCash: 42_000_00,
      countedExpense: 3_000_00,
      netInvested: 0,
      unaccountedSpend: 0,
    });
  });

  it('keeps lending and repayments out of spending', () => {
    const result = matching({
      accounts: [account('hdfc', 'bank', 50_000_00), account('lent', 'lent')],
      transactions: [
        t({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'lent', amount: 25_000_00 }),
        t({ type: 'transfer', accountId: 'lent', counterAccountId: 'hdfc', amount: 10_000_00 }),
      ],
    });
    expect(result.totals).toMatchObject({
      impliedOutflow: 0,
      countedExpense: 0,
      unaccountedSpend: 0,
    });
    expect(result.legacy.totalCash).toBe(50_000_00);
  });

  it('counts transfers into `other` accounts as Net invested, not spending', () => {
    const result = matching({
      accounts: [account('hdfc', 'bank', 50_000_00), account('investments', 'other')],
      transactions: [
        t({
          type: 'transfer',
          accountId: 'hdfc',
          counterAccountId: 'investments',
          amount: 10_000_00,
        }),
        t({
          type: 'transfer',
          accountId: 'investments',
          counterAccountId: 'hdfc',
          amount: 2_000_00,
        }),
      ],
    });
    expect(result.totals).toMatchObject({
      impliedOutflow: 8_000_00,
      netInvested: 8_000_00,
      impliedSpend: 0,
      countedExpense: 0,
      unaccountedSpend: 0,
    });
    expect(result.accounts.find((r) => r.accountId === 'investments')!.inTotalCash).toBe(false);
    expect(result.totals.netInvestedOther).toBe(8_000_00);
  });

  it('keeps Net invested in other assets apart from buys of holdings (SPEC v0.41)', () => {
    const result = matching({
      accounts: [account('hdfc', 'bank', 50_000_00), account('gold', 'other')],
      transactions: [
        t({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'gold', amount: 10_000_00 }),
        t({ type: 'transfer', accountId: 'gold', counterAccountId: 'hdfc', amount: 10_000_00 }),
        t({ type: 'investment', accountId: 'hdfc', amount: 5_000_00, categoryId: null }),
      ],
    });
    expect(result.totals).toMatchObject({ netInvested: 5_000_00, netInvestedOther: 0 });
  });
});

describe('computeTally: FX effect', () => {
  // SPEC §6.3: AED 10,000 at 23.00, AED 1,000 spent at 23.10, AED 9,000 left at 23.30.
  const mashreq = account('mashreq', 'bank', 10_000_00, { currency: 'AED' });
  const spend = t({
    type: 'expense',
    accountId: 'mashreq',
    currency: 'AED',
    amount: 1_000_00,
    baseAmount: 23_100_00,
  });

  it('shows the SPEC example as a ₹2,800 gain, so nothing looks unaccounted', () => {
    const result = tally({
      accounts: [mashreq],
      transactions: [spend],
      openingRates: { AED: rate('23') },
      closingRates: { AED: rate('23.3') },
      snapshots: new Map([['mashreq', 9_000_00]]),
    });
    expect(result.accounts[0]).toMatchObject({
      openingBase: 230_000_00,
      flowsBase: -23_100_00,
      expectedBase: 209_700_00,
      fxRevaluation: 2_800_00,
    });
    expect(result.totals).toMatchObject({
      impliedOutflow: 20_300_00,
      fxEffect: 2_800_00,
      impliedSpend: 23_100_00,
      countedExpense: 23_100_00,
      unaccountedSpend: 0,
    });
  });

  // SPEC §6.2 (v0.64): the part is valued at the payment's rate, so a rupee balance can hold ₹1,000
  // that cost ₹1,035: FX, not spending nobody explained.
  const ravi = account('ravi', 'lent');
  const abroad = { currency: 'AED', amount: 45_00, baseAmount: 1_035_00 };
  it.each([
    [
      'an expense that is all theirs',
      [
        t({ type: 'expense', accountId: 'mashreq', ...abroad }),
        t({ type: 'refund', accountId: 'ravi', amount: 1_000_00, baseAmount: 1_035_00 }),
      ],
      { counted: 0, income: 0, fx: -35_00 },
    ],
    [
      'an income of which ₹400 pays back',
      [
        t({
          type: 'transfer',
          accountId: 'ravi',
          counterAccountId: 'mashreq',
          amount: 1_000_00,
          counterAmount: 45_00,
          baseAmount: 1_035_00,
          counterBaseAmount: 1_035_00,
        }),
        t({ type: 'income', accountId: 'ravi', amount: 600_00, baseAmount: 621_00 }),
      ],
      { counted: 0, income: 621_00, fx: 14_00 },
    ],
  ])('explains a rupee part on an AED account: %s', (_, transactions, expected) => {
    const result = matching({
      accounts: [mashreq, ravi],
      transactions,
      openingRates: { AED: rate('23') },
      closingRates: { AED: rate('23') },
    });
    expect(result.totals).toMatchObject({
      countedExpense: expected.counted,
      income: expected.income,
      fxRevaluation: expected.fx,
      unaccountedSpend: 0,
    });
  });

  it("moves value, not spending, when a part's payment is on an `other` account", () => {
    const result = matching({
      accounts: [account('pnb'), ravi, account('fund', 'other', 5_000_00)],
      transactions: [
        t({ id: 'p1', type: 'expense', accountId: 'fund', amount: 300_00 }),
        t({ id: 'l1', partOfId: 'p1', type: 'refund', accountId: 'ravi', amount: 200_00 }),
      ],
    });
    expect(result.totals).toMatchObject({
      countedExpense: 0,
      netInvested: -200_00,
      netInvestedOther: -200_00,
      unaccountedSpend: 0,
    });
  });

  it('shows a fall in the rate as an FX loss', () => {
    const result = matching({
      accounts: [mashreq],
      transactions: [spend],
      openingRates: { AED: rate('23') },
      closingRates: { AED: rate('22.8') },
    });
    expect(result.totals.fxEffect).toBe(-1_700_00);
    expect(result.totals.unaccountedSpend).toBe(0);
    expect(result.legacy.deficit).toBe(-1_700_00); // = FX effect − Unaccounted spend
  });

  it('keeps Deficit = FX effect − Unaccounted spend with an FX gain and a gap', () => {
    const result = tally({
      accounts: [mashreq, account('hdfc', 'bank', 50_000_00)],
      transactions: [spend, t({ type: 'expense', accountId: 'hdfc', amount: 1_000_00 })],
      openingRates: { AED: rate('23') },
      closingRates: { AED: rate('23.3') },
      snapshots: new Map([
        ['mashreq', 9_000_00],
        ['hdfc', 48_500_00],
      ]),
    });
    expect(result.totals.fxEffect).toBe(2_800_00);
    expect(result.totals.unaccountedSpend).toBe(500_00);
    expect(result.legacy.deficit).toBe(2_300_00);
    expect(result.legacy.deficit).toBe(result.totals.fxEffect - result.totals.unaccountedSpend);
  });

  it('counts the conversion difference of a cross-currency transfer', () => {
    const result = matching({
      accounts: [mashreq, account('hdfc')],
      transactions: [
        t({
          type: 'transfer',
          accountId: 'mashreq',
          counterAccountId: 'hdfc',
          currency: 'AED',
          amount: 10_000_00,
          counterAmount: 227_100_00,
          baseAmount: 232_000_00,
          counterBaseAmount: 227_100_00,
        }),
      ],
      openingRates: { AED: rate('23.2') },
      closingRates: { AED: rate('23.2') },
    });
    expect(result.totals).toMatchObject({
      conversionDifference: -4_900_00,
      fxRevaluation: 0,
      fxEffect: -4_900_00,
      impliedOutflow: 4_900_00,
      impliedSpend: 0,
      unaccountedSpend: 0,
    });
  });

  it('lists missing rates and unconverted transactions', () => {
    const result = tally({
      accounts: [mashreq],
      transactions: [{ ...spend, baseAmount: null }],
    });
    expect(result.missingRates).toEqual(['AED']);
    expect(result.unconvertedCount).toBe(1);
    expect(foreignCurrencies(result)).toEqual(['AED']);
  });
});

describe('computeTally: identity', () => {
  it('Σ per-account unaccounted (base) = overall unaccounted spend, up to rounding', () => {
    const result = tally({
      accounts: [
        account('hdfc', 'bank', 123_456_78),
        account('card', 'credit_card', -9_876_54),
        account('cash', 'cash', 4_321_00),
        account('lent', 'lent', 25_000_00),
        account('investments', 'other', 50_000_00),
        account('mashreq', 'bank', 7_777_77, { currency: 'AED' }),
        account('usd', 'wallet', 333_33, { currency: 'USD' }),
      ],
      transactions: [
        t({ type: 'income', accountId: 'hdfc', amount: 250_000_00, categoryId: SALARY_ID }),
        t({ type: 'expense', accountId: 'card', amount: 12_345_67 }),
        t({ type: 'refund', accountId: 'card', amount: 1_234_56 }),
        t({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'card', amount: 9_876_54 }),
        t({
          type: 'transfer',
          accountId: 'hdfc',
          counterAccountId: 'investments',
          amount: 25_000_00,
        }),
        t({
          type: 'expense',
          accountId: 'mashreq',
          currency: 'AED',
          amount: 333_33,
          baseAmount: 7_689_99,
        }),
        t({
          type: 'transfer',
          accountId: 'mashreq',
          counterAccountId: 'hdfc',
          currency: 'AED',
          amount: 2_000_00,
          counterAmount: 45_901_23,
          baseAmount: 46_123_45,
          counterBaseAmount: 45_901_23,
        }),
        t({
          type: 'expense',
          accountId: 'usd',
          currency: 'USD',
          amount: 12_34,
          baseAmount: 1_051_11,
        }),
      ],
      openingRates: { AED: rate('23.0711'), USD: rate('84.9123') },
      closingRates: { AED: rate('23.4567'), USD: rate('85.4321') },
      snapshots: new Map([
        ['hdfc', 330_000_00],
        ['card', -11_000_00],
        ['cash', 4_000_00],
        ['lent', 25_000_00],
        ['investments', 75_000_00],
        ['mashreq', 5_400_00],
        ['usd', 300_00],
      ]),
    });
    const sumAccounts = result.accounts
      .filter((r) => r.inTotalCash)
      .reduce((s, r) => s + r.unaccountedBase!, 0);
    expect(Math.abs(sumAccounts - result.totals.unaccountedSpend)).toBeLessThanOrEqual(2);
    expect(result.totals.unaccountedSpend).not.toBe(0);
  });
});

describe('lockBlockers and gapAdjustment', () => {
  it('explains what is missing before a month can be locked', () => {
    const result = tally({ accounts: [account('hdfc', 'bank', 1_00)] });
    expect(lockBlockers(result, { ended: false, accountName: () => 'HDFC' })).toEqual([
      'The month hasn’t ended yet.',
      'Enter the actual balance for HDFC.',
    ]);
    const done = matching({ accounts: [account('hdfc', 'bank', 1_00)] });
    expect(lockBlockers(done, { ended: true })).toEqual([]);
  });

  it('records a gap as an expense when money is missing and as income otherwise', () => {
    expect(gapAdjustment(500_00)).toEqual({ type: 'expense', amount: 500_00 });
    expect(gapAdjustment(-200_00)).toEqual({ type: 'income', amount: 200_00 });
    expect(gapAdjustment(0)).toBeNull();
  });
});

describe('computeTally: Asset Value from month-end prices (Phase 8.7, SPEC v0.21)', () => {
  // HDFC sends ₹10,000 to the PF account and buys stocks for ₹20,000. The holdings are worth
  // ₹2,25,000 at month-end prices (₹2,00,000 before + ₹20,000 bought + ₹5,000 gain), and the PF
  // account's actual balance shows a ₹5,000 value change: market gain = ₹10,000.
  const accounts = [account('hdfc', 'bank', 1_00_000_00), account('pf', 'other', 5_00_000_00)];
  const transactions = [
    t({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'pf', amount: 10_000_00 }),
    t({ type: 'investment', accountId: 'hdfc', amount: 20_000_00, categoryId: null }),
  ];
  const snapshots = new Map([
    ['hdfc', 70_000_00],
    ['pf', 5_15_000_00],
  ]);
  const portfolio = { value: 2_25_000_00, missingPrices: [] };

  it('values the holdings and the other accounts; an imported previous month gets their opening', () => {
    const r = tally({
      accounts,
      transactions,
      snapshots,
      portfolio,
      previous: { legacyTotalCash: 1_00_000_00, assetValue: 2_00_000_00, otherIncluded: false },
    });
    expect(r.totals.netInvested).toBe(30_000_00);
    expect(r.legacy).toMatchObject({
      assetValue: 7_40_000_00,
      portfolioValue: 2_25_000_00,
      otherValue: 5_15_000_00,
      cashAssetEq: 8_10_000_00,
      marketGain: 10_000_00,
    });
  });

  it('takes a live previous Asset Value as it is', () => {
    const r = tally({
      accounts,
      transactions,
      snapshots,
      portfolio,
      previous: { legacyTotalCash: 1_00_000_00, assetValue: 7_00_000_00, otherIncluded: true },
    });
    expect(r.legacy.marketGain).toBe(10_000_00);
  });

  it('adds the opening value of an other account opened this month, so it is no market gain (v0.41)', () => {
    // Gold is opened on the 5th with ₹40,000 and is worth ₹45,000 at month-end: ₹5,000 gain.
    const gold = account('gold', 'other', 40_000_00, { openingDate: `${M}-05` });
    const r = tally({
      accounts: [...accounts, gold],
      transactions,
      snapshots: new Map([...snapshots, ['gold', 45_000_00]]),
      portfolio,
      previous: { legacyTotalCash: 1_00_000_00, assetValue: 7_00_000_00, otherIncluded: true },
    });
    expect(r.legacy.assetValue).toBe(7_85_000_00);
    expect(r.legacy.marketGain).toBe(15_000_00);
    // An imported previous month already adds every other account's opening: unchanged.
    const imported = tally({
      accounts: [...accounts, gold],
      transactions,
      snapshots: new Map([...snapshots, ['gold', 45_000_00]]),
      portfolio,
      previous: { legacyTotalCash: 1_00_000_00, assetValue: 2_00_000_00, otherIncluded: false },
    });
    expect(imported.legacy.marketGain).toBe(15_000_00);
  });

  it('blocks the lock while a held instrument has no month-end price', () => {
    const r = tally({
      accounts,
      transactions,
      snapshots,
      portfolio: { value: 0, missingPrices: ['Alpha Ltd', 'Beta Fund'] },
      previous: null,
    });
    expect(r.missingPrices).toEqual(['Alpha Ltd', 'Beta Fund']);
    expect(lockBlockers(r, { ended: true })).toEqual([
      'Enter the month-end price for Alpha Ltd, Beta Fund.',
    ]);
  });

  it('keeps previous + Net invested when no portfolio is given', () => {
    const r = tally({
      accounts,
      transactions,
      snapshots,
      previous: { legacyTotalCash: 1_00_000_00, assetValue: 2_00_000_00 },
    });
    expect(r.legacy.assetValue).toBe(2_30_000_00);
    expect(r.legacy.marketGain).toBe(0);
    expect(r.missingPrices).toEqual([]);
  });
});

describe('an Owed balance without an entered balance (SPEC §6.4, v0.63)', () => {
  const input: Partial<TallyInput> = {
    accounts: [
      account('hdfc', 'bank', 50_000_00),
      account('ravi', 'lent', 1_000_00),
      account('gone', 'lent', 0, { status: 'closed', closedOn: `${M}-20` }),
    ],
    transactions: [
      t({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'ravi', amount: 2_000_00 }),
    ],
  };
  const row = (result: MonthTally, id: string) => result.accounts.find((r) => r.accountId === id)!;

  it("is filled with the app's own figure, and nothing asks for it", () => {
    const result = tally(input);
    expect(row(result, 'ravi')).toMatchObject({
      expected: 3_000_00,
      actual: 3_000_00,
      actualBase: 3_000_00,
      unaccounted: 0,
      unaccountedBase: 0,
      filled: true,
    });
    expect(result.missingSnapshots).toEqual(['hdfc']);
    // The bank still has to be entered; a balance closed by the month's end needs none.
    expect(row(result, 'hdfc').filled).toBeUndefined();
    expect(row(result, 'gone')).toMatchObject({ actual: null });
    expect(row(result, 'gone').filled).toBeUndefined();
  });

  it('an entered figure wins, and its gap counts', () => {
    const result = tally({
      ...input,
      snapshots: new Map([
        ['hdfc', 48_000_00],
        ['ravi', 2_900_00],
      ]),
    });
    expect(row(result, 'ravi')).toMatchObject({ actual: 2_900_00, unaccounted: 100_00 });
    expect(row(result, 'ravi').filled).toBeUndefined();
    expect(result.totals.unaccountedSpend).toBe(100_00);
    expect(result.missingSnapshots).toEqual([]);
  });

  it('converts at the month-end rate, which it needs like any foreign balance', () => {
    const accounts = [account('test-co', 'lent', 100_00, { currency: 'AED' })];
    const rates = { closingRates: { AED: rate('24') }, openingRates: { AED: rate('23') } };
    const result = tally({ accounts, ...rates });
    expect(row(result, 'test-co')).toMatchObject({
      actual: 100_00,
      actualBase: 2_400_00,
      fxRevaluation: 100_00,
      filled: true,
    });
    expect(result.totals.unaccountedSpend).toBe(0);
    expect(tally({ accounts }).missingRates).toEqual(['AED']);
  });
});
