import { describe, expect, it } from 'vitest';
import { UNACCOUNTED_ID } from './categories';
import { formatMoney } from './money';
import type { MonthHolding } from './month-prices';
import { closeProgress, marketGainWithPrices, type CloseProgressDetail } from './month-close';
import {
  MIN_AVERAGE_MONTHS,
  monthReview,
  reviewSentence,
  UNUSUAL_RATIO_BP,
  type MonthReviewInput,
  type ReviewHeadline,
  type ReviewTransaction,
} from './month-review';
import { netWorthBridge } from './net-worth-bridge';
import type { ReportMonth } from './reports';
import type { MonthRate, MonthTally, TallyAccountRow } from './tally';

// Synthetic figures only (R10).
const M = '2026-11';

const row = (accountId: string, over: Partial<TallyAccountRow> = {}): TallyAccountRow => ({
  accountId,
  name: accountId,
  type: 'bank',
  currency: 'INR',
  inTotalCash: true,
  openAtMonthEnd: true,
  opening: 0,
  openingSource: 'computed',
  flows: 0,
  expected: 1_000_00,
  actual: null,
  unaccounted: null,
  openingBase: 0,
  flowsBase: 0,
  expectedBase: 1_000_00,
  actualBase: null,
  unaccountedBase: null,
  fxRevaluation: 0,
  ...over,
});

const matched = (id: string, over: Partial<TallyAccountRow> = {}) =>
  row(id, { actual: 1_000_00, unaccounted: 0, ...over });

function tally(over: Partial<MonthTally> = {}, marketGain = 0): MonthTally {
  return {
    month: M,
    baseCurrency: 'INR',
    accounts: [],
    totals: {
      openingTotalCash: 0,
      closingTotalCash: 0,
      income: 0,
      expenses: 0,
      refunds: 0,
      countedExpense: 0,
      netInvested: 0,
      conversionDifference: 0,
      fxRevaluation: 0,
      fxEffect: 0,
      impliedOutflow: 0,
      impliedSpend: 0,
      unaccountedSpend: 0,
    },
    legacy: {
      previousTotalCash: 0,
      totalCash: 0,
      fixedIncome: 0,
      otherIncome: 0,
      totalReduction: 0,
      invested: 0,
      deficit: 0,
      assetValue: 0,
      cashAssetEq: 0,
      realizedPassiveIncome: 0,
      marketGain,
    },
    spendingByCategory: [],
    incomeByCategory: [],
    unconvertedCount: 0,
    missingSnapshots: [],
    missingRates: [],
    missingPrices: [],
    ...over,
  };
}

const holding = (over: Partial<MonthHolding> = {}): MonthHolding => ({
  instrumentId: 'i1',
  name: 'Gamma Foods',
  type: 'equity',
  quantity: 20_000,
  pendingCost: 0,
  price: 200_0000,
  priceDate: '2026-11-30',
  source: 'fetched',
  value: 4_000_00,
  ...over,
});

const usd = (over: Partial<MonthRate> = {}): MonthRate => ({
  currency: 'USD',
  closingRate: 85_0000000000,
  closingSource: 'fetched',
  closingRateDate: '2026-11-30',
  openingRate: 84_0000000000,
  openingFrom: 'previous',
  ...over,
});

const detail = (over: Partial<CloseProgressDetail> = {}): CloseProgressDetail => ({
  status: 'open',
  ended: true,
  canLock: true,
  tally: tally(),
  rates: [],
  holdings: [],
  ...over,
});

describe('closeProgress', () => {
  it('a filled Owed balance is done, with no gap (SPEC v0.63)', () => {
    const owed = matched('ravi', { type: 'lent', filled: true });
    const t = tally({ accounts: [matched('a'), owed] });
    const p = closeProgress(detail({ tally: t }));
    expect(p.balances).toMatchObject({ done: 2, total: 2 });
    expect(p.gaps.open).toBe(0);
    expect(p).toMatchObject({ remaining: 0, canLock: true });
  });

  it('a fresh month: every balance missing, nothing to lock', () => {
    const t = tally({ accounts: [row('a'), row('b')], missingSnapshots: ['a', 'b'] });
    const p = closeProgress(detail({ tally: t, canLock: false }));
    expect(p.balances).toEqual({
      done: 0,
      total: 2,
      rows: [
        { accountId: 'a', state: 'missing' },
        { accountId: 'b', state: 'missing' },
      ],
    });
    expect(p.remaining).toBe(2);
    expect(p.canLock).toBe(false);
  });

  it('all matched: done, Lock allowed', () => {
    const p = closeProgress(detail({ tally: tally({ accounts: [matched('a'), matched('b')] }) }));
    expect(p.balances.done).toBe(2);
    expect(p.gaps).toEqual({ open: 0, accountIds: [] });
    expect(p.remaining).toBe(0);
    expect(p.canLock).toBe(true);
  });

  it('a gap counts as a balance done but blocks Lock while the server would allow it', () => {
    const t = tally({ accounts: [matched('a'), row('b', { actual: 950_00, unaccounted: 50_00 })] });
    const p = closeProgress(detail({ tally: t, canLock: true }));
    expect(p.balances.done).toBe(2);
    expect(p.balances.rows[1]!.state).toBe('gap');
    expect(p.gaps).toEqual({ open: 1, accountIds: ['b'] });
    expect(p.remaining).toBe(1);
    expect(p.canLock).toBe(false);
  });

  it('a closed account without a balance is left out; one with a balance stays', () => {
    const t = tally({
      accounts: [
        row('gone', { openAtMonthEnd: false }),
        matched('kept', { openAtMonthEnd: false }),
      ],
    });
    expect(closeProgress(detail({ tally: t })).balances.rows.map((r) => r.accountId)).toEqual([
      'kept',
    ]);
  });

  it('rates: a foreign account needs a closing rate; missing ones are named', () => {
    const t = tally({ accounts: [matched('a'), matched('u', { currency: 'USD' })] });
    expect(closeProgress(detail({ tally: t, rates: [usd()] })).rates).toEqual({
      done: 1,
      total: 1,
      missing: [],
    });
    const missing = closeProgress(
      detail({
        tally: { ...t, missingRates: ['USD'] },
        rates: [usd({ closingRate: null })],
        canLock: false,
      }),
    );
    expect(missing.rates).toEqual({ done: 0, total: 1, missing: ['USD'] });
    expect(missing.remaining).toBe(1);
    // A missing opening rate shows in missingRates even with a closing rate.
    expect(
      closeProgress(detail({ tally: { ...t, missingRates: ['USD'] }, rates: [usd()] })).rates
        .missing,
    ).toEqual(['USD']);
  });

  it('prices: held instruments only; pending units alone need no price', () => {
    const p = closeProgress(
      detail({
        tally: tally({ accounts: [matched('a')] }),
        holdings: [
          holding(),
          holding({ instrumentId: 'i2', name: 'Fund One', price: null, value: null }),
          holding({ instrumentId: 'i3', name: 'Pending', quantity: 0, price: null, value: 500_00 }),
        ],
        canLock: false,
      }),
    );
    expect(p.prices).toEqual({ done: 1, total: 2, missing: ['Fund One'] });
    expect(p.remaining).toBe(1);
  });

  it('unconverted transactions count as one thing left', () => {
    const p = closeProgress(
      detail({ tally: tally({ accounts: [matched('a')], unconvertedCount: 3 }), canLock: false }),
    );
    expect(p.unconverted).toBe(3);
    expect(p.remaining).toBe(1);
    expect(p.canLock).toBe(false);
  });

  it('a month not ended or already locked never allows Lock', () => {
    const t = tally({ accounts: [matched('a')] });
    expect(closeProgress(detail({ tally: t, ended: false })).canLock).toBe(false);
    expect(closeProgress(detail({ tally: t, status: 'locked' })).canLock).toBe(false);
  });
});

describe('marketGainWithPrices', () => {
  const h = [
    holding(),
    holding({ instrumentId: 'i2', name: 'Fund One', price: null, value: null }),
  ];
  it('moves the stored gain by the typed price', () => {
    // 20 units: 200 → 210 = +₹200.
    expect(marketGainWithPrices(tally({}, 1_000_00), h, { i1: 210_0000 }, 'INR')).toBe(1_200_00);
  });
  it('a holding without a price counts from 0', () => {
    expect(marketGainWithPrices(tally({}, 1_000_00), h, { i2: 10_0000 }, 'INR')).toBe(1_200_00);
  });
  it('no edits: the stored gain', () => {
    expect(marketGainWithPrices(tally({}, -500_00), h, {}, 'INR')).toBe(-500_00);
  });
});

// ── The review ──

const rm = (month: string, over: Partial<ReportMonth> = {}): ReportMonth => ({
  month,
  kind: 'live',
  status: 'locked',
  current: false,
  combinedInto: null,
  combinedFrom: [],
  income: 100_000_00,
  spending: 60_000_00,
  unaccountedRecorded: 0,
  unaccountedUnexplained: 0,
  savings: 40_000_00,
  savingsRateBp: 4000,
  netInvested: 0,
  totalCash: null,
  cashAssetEq: null,
  fxEffect: null,
  marketGain: null,
  bridge: null,
  notes: null,
  spendingByCategory: [],
  rate: null,
  ...over,
});

/** M−n as YYYY-MM. */
const ago = (n: number) => {
  const d = new Date(Date.UTC(2026, 10 - n, 1));
  return d.toISOString().slice(0, 7);
};

const bridge = (
  month: string,
  f: {
    opening: number;
    closing: number;
    saved?: number;
    market?: number;
    fx?: number;
    un?: number;
  },
) =>
  netWorthBridge({
    month,
    opening: f.opening,
    closing: f.closing,
    income: f.saved ?? 0,
    spending: 0,
    unaccountedSpend: f.un ?? 0,
    fxEffect: f.fx ?? 0,
    marketGain: f.market ?? 0,
  });

const food = 'cat-food';
const travel = 'cat-travel';
const shopping = 'cat-shopping';
const flights = 'cat-flights'; // a sub-category of travel

const expense = (over: Partial<ReviewTransaction>): ReviewTransaction => ({
  id: 't',
  type: 'expense',
  status: 'confirmed',
  date: `${M}-10`,
  accountId: 'a',
  categoryId: food,
  merchant: null,
  baseAmount: 100_00,
  isAdjustment: false,
  ...over,
});

function review(over: Partial<MonthReviewInput> = {}) {
  return monthReview({
    month: M,
    months: [],
    tally: tally({ accounts: [matched('a'), matched('b')] }),
    budget: null,
    transactions: [],
    topLevelOf: (id) => (id === flights ? travel : id),
    ...over,
  });
}

/** Twelve ordinary months before M (Food ₹20,000, Travel ₹10,000) and M itself. */
function year(
  current: Partial<ReportMonth>,
  before: (n: number) => Partial<ReportMonth> = () => ({}),
) {
  return [
    rm(M, current),
    ...Array.from({ length: 12 }, (_, i) =>
      rm(ago(i + 1), {
        spendingByCategory: [
          { categoryId: food, amount: 20_000_00 },
          { categoryId: travel, amount: 10_000_00 },
        ],
        ...before(i + 1),
      }),
    ),
  ];
}

describe('monthReview: figures', () => {
  it('compares with the previous month and the 12-month average', () => {
    const r = review({
      months: year(
        { income: 110_000_00, spending: 66_000_00, savings: 44_000_00, savingsRateBp: 4000 },
        (n) => (n === 1 ? { income: 100_000_00 } : { income: 90_000_00 }),
      ),
    });
    expect(r.figures.previousMonth).toBe('2026-10');
    expect(r.figures.income).toEqual({
      value: 110_000_00,
      previous: 100_000_00,
      // (100,000 + 11 × 90,000) / 12
      average: 90_833_33,
      changeBp: 1000,
    });
    expect(r.figures.spending.changeBp).toBe(1000);
    expect(r.figures.savingsRateBp).toBe(4000);
  });

  it('averages over the months with figures; fewer than 3 gives none', () => {
    const three = review({
      months: [rm(M), rm(ago(1)), rm(ago(2), { income: 70_000_00 }), rm(ago(3), { savings: null })],
    });
    expect(three.figures.income.average).toBe(90_000_00);
    // Savings: two months with figures.
    expect(three.figures.saved.average).toBeNull();
    const two = review({ months: [rm(M), rm(ago(1)), rm(ago(2))] });
    expect(two.figures.income.average).toBeNull();
    expect(MIN_AVERAGE_MONTHS).toBe(3);
  });

  it('net worth change from the bridges; without the previous month none', () => {
    const r = review({
      months: [
        rm(M, {
          bridge: bridge(M, { opening: 1_000_000_00, closing: 1_100_000_00, market: 80_000_00 }),
        }),
        rm(ago(1), { bridge: bridge(ago(1), { opening: 950_000_00, closing: 1_000_000_00 }) }),
      ],
    });
    expect(r.figures.netWorthChange).toMatchObject({
      value: 100_000_00,
      previous: 50_000_00,
      changeBp: 10_000,
    });
    expect(review({ months: [rm(M)] }).figures.netWorthChange.value).toBeNull();
  });

  it('a negative saving compares like any figure', () => {
    const r = review({
      months: [
        rm(M, { savings: -12_000_00, savingsRateBp: null }),
        rm(ago(1), { savings: 10_000_00 }),
      ],
    });
    expect(r.figures.saved).toMatchObject({
      value: -12_000_00,
      previous: 10_000_00,
      changeBp: -22_000,
    });
  });

  it('falls back to the tally for the bridge when the report has none', () => {
    const t = tally({ accounts: [matched('a')] }, 5_000_00);
    t.totals.income = 10_000_00;
    t.legacy.cashAssetEq = 120_000_00;
    const r = review({ tally: t, months: [rm(M), rm(ago(1), { cashAssetEq: 100_000_00 })] });
    expect(r.bridge).toMatchObject({
      opening: 100_000_00,
      closing: 120_000_00,
      marketGain: 5_000_00,
    });
    expect(r.headline.netWorthChange).toBe(20_000_00);
  });
});

describe('monthReview: the headline driver', () => {
  const withBridge = (b: Parameters<typeof bridge>[1]) =>
    review({ months: [rm(M, { bridge: bridge(M, b) })] }).headline;

  it('market gains drive a rise', () => {
    const h = withBridge({
      opening: 0,
      closing: 185_000_00,
      saved: 62_000_00,
      market: 131_000_00,
      fx: -8_000_00,
    });
    expect(h).toMatchObject({
      netWorthChange: 185_000_00,
      driver: 'marketGain',
      driverMostly: true,
    });
  });

  it('a market loss drives a fall even with savings', () => {
    const h = withBridge({
      opening: 100_000_00,
      closing: 67_000_00,
      saved: 65_000_00,
      market: -98_000_00,
    });
    expect(h).toMatchObject({ driver: 'marketLoss', driverMostly: true });
  });

  it('a currency move drives the change', () => {
    const h = withBridge({ opening: 0, closing: 30_000_00, saved: 10_000_00, fx: 20_000_00 });
    expect(h.driver).toBe('currencyGain');
  });

  it('spending more than earned, and "led by" when the part is under half', () => {
    const h = withBridge({
      opening: 0,
      closing: -10_000_00,
      saved: -4_000_00,
      market: -3_000_00,
      fx: -3_000_00,
    });
    expect(h).toMatchObject({ driver: 'spentMore', driverMostly: false });
  });

  it('no change, no driver', () => {
    expect(withBridge({ opening: 5, closing: 5, saved: 10 }).driver).toBeNull();
  });
});

describe('monthReview: budgets, changes, unusual, tracking', () => {
  it('budgets within, over and none', () => {
    const r = review({
      budget: [
        { categoryId: food, limit: 20_000_00, spent: 19_000_00 },
        { categoryId: travel, limit: 5_000_00, spent: 8_000_00 },
        { categoryId: shopping, limit: 3_000_00, spent: 4_400_00 },
        { categoryId: 'cat-none', limit: null, spent: 900_00 },
      ],
    });
    expect(r.budgets).toEqual({
      withLimit: 3,
      within: 1,
      over: [
        { categoryId: travel, over: 3_000_00 },
        { categoryId: shopping, over: 1_400_00 },
      ],
    });
    expect(review({ budget: [{ categoryId: food, limit: null, spent: 1 }] }).budgets).toBeNull();
    expect(review({ budget: null }).budgets).toBeNull();
  });

  it('the top 3 changes against last month, ignoring small ones and Unaccounted', () => {
    const r = review({
      months: [
        rm(M, {
          spending: 100_000_00,
          spendingByCategory: [
            { categoryId: travel, amount: 34_000_00 },
            { categoryId: food, amount: 18_900_00 },
            { categoryId: shopping, amount: 5_000_00 },
            { categoryId: 'cat-small', amount: 900_00 },
            { categoryId: UNACCOUNTED_ID, amount: 20_000_00 },
            { categoryId: null, amount: 2_000_00 },
          ],
        }),
        rm(ago(1), {
          spendingByCategory: [
            { categoryId: travel, amount: 22_000_00 },
            { categoryId: food, amount: 22_000_00 },
            { categoryId: 'cat-gone', amount: 4_000_00 },
            { categoryId: 'cat-small', amount: 100_00 },
          ],
        }),
      ],
    });
    // Floor: 1 % of ₹1,00,000 = ₹1,000: Small (+₹800) is left out, and Food (−₹3,100) is fourth.
    expect(r.changes).toEqual([
      { categoryId: travel, amount: 34_000_00, previous: 22_000_00, change: 12_000_00 },
      { categoryId: shopping, amount: 5_000_00, previous: 0, change: 5_000_00 },
      { categoryId: 'cat-gone', amount: 0, previous: 4_000_00, change: -4_000_00 },
    ]);
  });

  it('unusual categories: exactly 1.5× counts; below 1 % of spending doesn’t; a new one has no ratio', () => {
    const r = review({
      months: year({
        spending: 100_000_00,
        spendingByCategory: [
          { categoryId: food, amount: 20_000_00 },
          { categoryId: travel, amount: 15_000_00 }, // exactly 1.5 × 10,000
          { categoryId: 'cat-tiny', amount: 900_00 }, // new, but under ₹1,000
          { categoryId: 'cat-new', amount: 3_000_00 },
        ],
      }),
    });
    expect(r.unusual.categories).toEqual([
      { categoryId: travel, amount: 15_000_00, average: 10_000_00, ratioBp: UNUSUAL_RATIO_BP },
      { categoryId: 'cat-new', amount: 3_000_00, average: 0, ratioBp: null },
    ]);
    const below = review({
      months: year({
        spending: 100_000_00,
        spendingByCategory: [{ categoryId: travel, amount: 14_999_00 }],
      }),
    });
    expect(below.unusual.categories).toEqual([]);
  });

  it('no unusual categories with fewer than 3 months before', () => {
    const r = review({
      months: [
        rm(M, { spendingByCategory: [{ categoryId: travel, amount: 50_000_00 }] }),
        rm(ago(1)),
      ],
    });
    expect(r.unusual.categories).toEqual([]);
  });

  it('the largest expenses: no adjustments, transfers, pending or unconverted ones; the ratio note', () => {
    const r = review({
      months: year({
        spending: 100_000_00,
        spendingByCategory: [{ categoryId: travel, amount: 21_000_00 }],
      }),
      transactions: [
        expense({ id: 'flight', categoryId: flights, baseAmount: 18_000_00, merchant: 'Flights' }),
        expense({
          id: 'adj',
          baseAmount: 50_000_00,
          isAdjustment: true,
          categoryId: UNACCOUNTED_ID,
        }),
        expense({ id: 'move', type: 'transfer', baseAmount: 90_000_00 }),
        expense({ id: 'pending', status: 'pending', baseAmount: 70_000_00 }),
        expense({ id: 'usd', baseAmount: null }),
        expense({ id: 'rent', baseAmount: 25_000_00, merchant: 'Rent' }),
        expense({ id: 'small', baseAmount: 1_000_00 }),
        expense({ id: 'tiny', baseAmount: 10_00 }),
        expense({ id: 'other-month', date: '2026-10-31', baseAmount: 99_000_00 }),
      ],
    });
    expect(r.unusual.transactions.map((t) => t.id)).toEqual(['rent', 'flight', 'small']);
    expect(r.unusual.transactions[1]).toEqual({
      id: 'flight',
      amount: 18_000_00,
      categoryId: flights,
      merchant: 'Flights',
      date: `${M}-10`,
      unusualCategoryId: travel,
      ratioBp: 21_000,
    });
    expect(r.unusual.transactions[0]!.ratioBp).toBeNull();
  });

  it("of a payment with an owed part, only the owner's share is an expense (SPEC v0.63)", () => {
    const owed = (baseAmount: number) => ({
      id: 'link',
      accountId: 'owed',
      amount: 1,
      currency: 'INR',
      baseAmount,
      note: null,
    });
    const r = review({
      transactions: [
        expense({ id: 'paid-ahead', baseAmount: 90_000_00, part: owed(60_000_00) }),
        expense({ id: 'work-trip', baseAmount: 80_000_00, part: owed(80_000_00) }),
        expense({ id: 'flight', baseAmount: 40_000_00 }),
      ],
    });
    expect(r.unusual.transactions.map((t) => [t.id, t.amount])).toEqual([
      ['flight', 40_000_00],
      ['paid-ahead', 30_000_00],
    ]);
  });

  it('tracking leaves out a filled Owed balance: nobody checked it (SPEC v0.63)', () => {
    const filled = matched('ravi', { type: 'lent', filled: true });
    const r = review({ tally: tally({ accounts: [matched('a'), filled] }) });
    expect(r.tracking).toMatchObject({ accounts: 1, matchedWithoutAdjustment: 1 });
  });

  it('tracking: recorded + unexplained, its share and the accounts matched without an adjustment', () => {
    const r = review({
      months: [
        rm(M, { spending: 50_000_00, unaccountedRecorded: 450_00, unaccountedUnexplained: 50_00 }),
      ],
      tally: tally({
        accounts: [
          matched('a'),
          matched('b'),
          matched('c'), // matched after an adjustment
          row('d', { actual: 900_00, unaccounted: 100_00 }), // left open
          row('e', { openAtMonthEnd: false }), // no balance
        ],
      }),
      transactions: [
        expense({ id: 'adj', accountId: 'c', isAdjustment: true, categoryId: UNACCOUNTED_ID }),
        expense({ id: 'x', accountId: 'a' }),
      ],
    });
    expect(r.tracking).toEqual({
      unaccounted: 500_00,
      shareBp: 100,
      accounts: 4,
      matchedWithoutAdjustment: 2,
    });
  });

  it('a month locked before Phase 8.7 (no market gain) still reviews', () => {
    const r = review({
      months: [rm(M, { marketGain: null })],
      tally: tally({ accounts: [matched('a')] }),
    });
    expect(r.headline.netWorthChange).toBeNull();
    expect(r.tracking.matchedWithoutAdjustment).toBe(1);
  });
});

describe('reviewSentence', () => {
  const money = (minor: number) => formatMoney(minor, 'INR', { whole: true });
  const h = (over: Partial<ReviewHeadline>): ReviewHeadline => ({
    income: 200_000_00,
    spending: 138_000_00,
    saved: 62_000_00,
    savingsRateBp: 3100,
    netWorthChange: null,
    driver: null,
    driverMostly: false,
    ...over,
  });

  const cases: [Partial<ReviewHeadline>, string][] = [
    [{}, 'You saved ₹62,000 (31 % of income).'],
    [
      { netWorthChange: 185_000_00, driver: 'marketGain', driverMostly: true },
      'You saved ₹62,000 (31 % of income). Net worth rose ₹1,85,000, mostly from market gains.',
    ],
    [
      {
        saved: -12_000_00,
        savingsRateBp: null,
        netWorthChange: -30_000_00,
        driver: 'marketLoss',
        driverMostly: false,
      },
      'You spent ₹12,000 more than you earned. Net worth fell ₹30,000, led by market losses.',
    ],
    [
      { income: 0, spending: 8_000_00, saved: -8_000_00, savingsRateBp: null },
      'No income was recorded; spending was ₹8,000.',
    ],
    [
      { income: 0, spending: 0, saved: 0, savingsRateBp: null },
      'No income or spending was recorded.',
    ],
    [
      {
        saved: -174_000_00,
        savingsRateBp: null,
        netWorthChange: -162_000_00,
        driver: 'spentMore',
        driverMostly: true,
      },
      'You spent ₹1,74,000 more than you earned. Net worth fell ₹1,62,000, mostly because of that.',
    ],
    [
      { saved: -20_000_00, savingsRateBp: null, netWorthChange: -50_000_00, driver: 'spentMore' },
      'You spent ₹20,000 more than you earned. Net worth fell ₹50,000, partly because of that.',
    ],
    [
      {
        income: 0,
        spending: 8_000_00,
        saved: -8_000_00,
        savingsRateBp: null,
        netWorthChange: -8_000_00,
        driver: 'spentMore',
        driverMostly: true,
      },
      'No income was recorded; spending was ₹8,000. Net worth fell ₹8,000, mostly because of that.',
    ],
    [{ netWorthChange: 0 }, 'You saved ₹62,000 (31 % of income). Net worth didn’t change.'],
    [{ netWorthChange: 5_000_00 }, 'You saved ₹62,000 (31 % of income). Net worth rose ₹5,000.'],
    [
      { netWorthChange: 40_000_00, driver: 'saved', driverMostly: true },
      'You saved ₹62,000 (31 % of income). Net worth rose ₹40,000, mostly from savings.',
    ],
    [
      { netWorthChange: 9_000_00, driver: 'currencyGain', driverMostly: true },
      'You saved ₹62,000 (31 % of income). Net worth rose ₹9,000, mostly from currency gains.',
    ],
  ];

  it.each(cases)('%o', (over, expected) => {
    expect(reviewSentence(h(over), money)).toBe(expected);
  });

  it('every template is neutral: no praise or blame words', () => {
    const drivers = [
      'saved',
      'spentMore',
      'marketGain',
      'marketLoss',
      'currencyGain',
      'currencyLoss',
      'unaccounted',
    ] as const;
    const outputs = [
      ...cases.map(([over]) => reviewSentence(h(over), money)),
      ...drivers.flatMap((driver) =>
        [true, false].flatMap((driverMostly) =>
          [1_000_00, -1_000_00].map((netWorthChange) =>
            reviewSentence(h({ driver, driverMostly, netWorthChange }), money),
          ),
        ),
      ),
    ];
    const banned =
      /\b(great|well done|bad|overspent|failed|should|only|good|poor|unfortunately|congrat\w*)\b|!/i;
    for (const text of outputs) expect(text).not.toMatch(banned);
  });
});
