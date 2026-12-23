import { describe, expect, it } from 'vitest';
import { STARTER_CATEGORIES } from './categories';
import { decimalToScaled } from './fx';
import {
  bridgeBreakdown,
  bridgeFromHeadlines,
  bridgeOpeningMonth,
  bridgeFromTally,
  bridgeSentence,
  firstStoredMonth,
  historySeries,
  latestMonthEnd,
  netWorthBridge,
  rangeStart,
  tallyOpening,
  type BridgeFigures,
} from './net-worth-bridge';
import {
  computeTally,
  type MonthHeadline,
  type MonthListItem,
  type TallyAccount,
  type TallyInput,
  type TallyTransaction,
} from './tally';

// Synthetic data only. Amounts are minor units (₹1 = 100).
const M = '2026-11';
const FOOD = STARTER_CATEGORIES.find((c) => c.name === 'Food')!.id;
const categories = STARTER_CATEGORIES.map(({ id, name, parentId }) => ({ id, name, parentId }));

function account(
  id: string,
  type: TallyAccount['type'],
  openingBalance: number,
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
  const transfer = p.type === 'transfer';
  return {
    status: 'confirmed',
    date: `${M}-10`,
    counterAccountId: null,
    counterAmount: transfer ? p.amount : null,
    categoryId: transfer ? null : FOOD,
    currency: 'INR',
    baseAmount: p.amount,
    counterBaseAmount: transfer ? p.amount : null,
    deletedAt: null,
    ...p,
  };
}

/**
 * A full month: salary, card spending with a refund, a stock buy, a card payment, money moved
 * into gold, gold's value updated, an AED account whose rate rose, and a ₹1,000 gap recorded
 * nowhere (actual HDFC below expected). The previous month is a locked live close.
 */
function scenario(extra: { accounts?: TallyAccount[]; snapshots?: [string, number][] } = {}) {
  const accounts = [
    account('hdfc', 'bank', 1_00_000_00),
    account('card', 'credit_card', 0),
    account('mashreq', 'bank', 10_000_00, { currency: 'AED' }),
    account('gold', 'other', 50_000_00),
    ...(extra.accounts ?? []),
  ];
  const transactions = [
    t({ type: 'income', accountId: 'hdfc', amount: 80_000_00, categoryId: null }),
    t({ type: 'expense', accountId: 'card', amount: 3_000_00 }),
    t({ type: 'refund', accountId: 'card', amount: 500_00 }),
    t({ type: 'investment', accountId: 'hdfc', amount: 20_000_00, categoryId: null }),
    t({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'card', amount: 5_000_00 }),
    t({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'gold', amount: 10_000_00 }),
    // Update value on gold: a value change, neither income nor spending.
    t({ type: 'income', accountId: 'gold', amount: 2_000_00, categoryId: null }),
    // AED 100 spent at 23.20.
    t({
      type: 'expense',
      accountId: 'mashreq',
      amount: 100_00,
      currency: 'AED',
      baseAmount: 2_320_00,
    }),
  ];
  const input: TallyInput = {
    month: M,
    baseCurrency: 'INR',
    accounts,
    transactions,
    categories,
    previousSnapshots: new Map([
      ['hdfc', 1_00_000_00],
      ['card', -5_000_00],
      ['mashreq', 10_000_00],
      ['gold', 50_000_00],
    ]),
    snapshots: new Map(),
    openingRates: { AED: decimalToScaled('23') },
    closingRates: { AED: decimalToScaled('23.5') },
    // Holdings worth ₹1,85,000 before, ₹20,000 bought, ₹5,000 gained.
    portfolio: { value: 2_10_000_00, missingPrices: [] },
    // Total Cash 1,00,000 − 5,000 + AED 10,000 × 23; Asset Value holdings + gold.
    previous: { legacyTotalCash: 3_25_000_00, assetValue: 2_35_000_00, otherIncluded: true },
  };
  const draft = computeTally(input);
  const snapshots = new Map(draft.accounts.map((r) => [r.accountId, r.expected]));
  snapshots.set('hdfc', snapshots.get('hdfc')! - 1_000_00);
  for (const [id, v] of extra.snapshots ?? []) snapshots.set(id, v);
  return computeTally({ ...input, snapshots });
}

const PREVIOUS_CLOSE = 3_25_000_00 + 2_35_000_00;

describe('the bridge from a live tally', () => {
  it('adds up exactly: opening + saved + market + currency + unaccounted = closing', () => {
    const tally = scenario();
    expect(tally.totals.unaccountedSpend).toBe(1_000_00);
    expect(tally.totals.fxEffect).not.toBe(0);
    expect(tallyOpening(tally)).toBe(PREVIOUS_CLOSE);
    const b = bridgeFromTally(tally, { opening: PREVIOUS_CLOSE });
    expect(b).toMatchObject({
      opening: PREVIOUS_CLOSE,
      income: 80_000_00,
      // ₹3,000 + AED 100 at ₹2,320 − the ₹500 refund.
      spending: 4_820_00,
      saved: 75_180_00,
      unaccounted: -1_000_00,
      residual: 0,
      closing: tally.legacy.cashAssetEq,
      notAvailable: [],
    });
    // Holdings +₹5,000 and gold's value change +₹2,000.
    expect(b.marketGain).toBe(7_000_00);
    expect(b.saved! + b.marketGain! + b.fxEffect! + b.unaccounted!).toBe(b.closing! - b.opening!);
  });

  it('puts accounts opened in the month under Other changes, not Market', () => {
    const tally = scenario({
      accounts: [
        account('newbank', 'bank', 5_000_00, { openingDate: `${M}-03` }),
        account('newgold', 'other', 40_000_00, { openingDate: `${M}-05` }),
      ],
      snapshots: [['newgold', 45_000_00]],
    });
    const b = bridgeFromTally(tally, { opening: PREVIOUS_CLOSE });
    expect(b.residual).toBe(45_000_00);
    // newgold's ₹5,000 rise is market; its ₹40,000 start isn't.
    expect(b.marketGain).toBe(12_000_00);
    const d = bridgeBreakdown({ tally, imported: null }, b);
    expect(d.other).toEqual({ openingDifference: 45_000_00, draftDifference: 0 });
    expect(d.market).toEqual({
      investments: 5_000_00,
      otherAssets: 7_000_00,
      others: [
        { accountId: 'gold', name: 'GOLD', opening: 50_000_00, closing: 62_000_00 },
        { accountId: 'newgold', name: 'NEWGOLD', opening: 40_000_00, closing: 45_000_00 },
      ],
    });
  });

  it('the first live month: corrected starts have a line, and touch no other part (v0.59)', () => {
    // The sheet had HDFC net of the card's ₹18,000 debt, and no card; AED 10,000 was AED 9,000.
    const rates = { AED: decimalToScaled('23') };
    const sheet = new Map([
      ['hdfc', 82_000_00],
      ['mashreq', 10_000_00],
      ['gold', 50_000_00],
    ]);
    const input: TallyInput = {
      month: M,
      baseCurrency: 'INR',
      accounts: [
        account('hdfc', 'bank', 1_00_000_00),
        account('card', 'credit_card', -18_000_00, { openingDate: `${M}-01` }),
        account('mashreq', 'bank', 9_000_00, { currency: 'AED' }),
        account('gold', 'other', 45_000_00),
        // Its value was never on the sheet, nor in the sheet's total.
        account('land', 'other', 7_000_00),
      ],
      transactions: [t({ type: 'expense', accountId: 'card', amount: 3_000_00 })],
      categories,
      previousSnapshots: sheet,
      sheetBalances: sheet,
      snapshots: new Map(),
      openingRates: rates,
      closingRates: rates,
      portfolio: { value: 1_85_000_00, missingPrices: [] },
      previous: { legacyTotalCash: 3_12_000_00, assetValue: 2_35_000_00 },
    };
    const opening = 3_12_000_00 + 2_35_000_00;
    const wrong = computeTally(input);
    // Before: only the card, which the sheet didn't have.
    expect(wrong.totals.startCorrected).toBe(-18_000_00);
    const corrected = new Map([
      ['hdfc', 1_00_000_00],
      ['mashreq', 9_000_00],
      ['gold', 45_000_00],
    ]);
    const tally = computeTally({ ...input, previousSnapshots: corrected });
    // HDFC and its card cancel out; AED 1,000 is left. Gold was never in the sheet's total.
    expect(tally.totals.startCorrected).toBe(-23_000_00);
    const b = bridgeFromTally(tally, { opening });
    expect(b).toMatchObject({
      saved: -3_000_00,
      fxEffect: 0,
      unaccounted: 0,
      startCorrected: -23_000_00,
      // Gold and land, which the sheet's Asset Value never counted.
      residual: 52_000_00,
    });
    // The legacy figures compare with the corrected total.
    expect(tally.legacy).toMatchObject({
      previousTotalCash: 3_12_000_00 - 23_000_00,
      totalReduction: 3_000_00,
      deficit: 0,
    });
    const d = bridgeBreakdown({ tally, imported: null }, b);
    expect(d.start).toEqual([
      { accountId: 'hdfc', name: 'HDFC', sheet: 82_000_00, opening: 1_00_000_00 },
      { accountId: 'card', name: 'CARD', sheet: null, opening: -18_000_00 },
      { accountId: 'mashreq', name: 'MASHREQ', sheet: 2_30_000_00, opening: 2_07_000_00 },
    ]);
    expect(d.other!.openingDifference).toBe(52_000_00);
    expect(bridgeSentence(b, { money: (m) => `₹${m / 100}`, openingLabel: '30 Nov' })).toContain(
      'starting balances corrected −₹23000',
    );
  });

  it("uses today's figure for the open month, labelled so far, the difference as Other changes", () => {
    const tally = scenario();
    const today = tally.legacy.cashAssetEq + 3_000_00;
    const b = bridgeFromTally(tally, { opening: PREVIOUS_CLOSE, closing: today, soFar: true });
    expect(b).toMatchObject({ soFar: true, closing: today, residual: 3_000_00 });
    expect(bridgeBreakdown({ tally, imported: null }, b).other).toEqual({
      openingDifference: 0,
      draftDifference: 3_000_00,
    });
  });

  it('breaks each part down', () => {
    const tally = scenario();
    const b = bridgeFromTally(tally, { opening: PREVIOUS_CLOSE });
    const d = bridgeBreakdown({ tally, imported: null }, b);
    expect(d.saved.income).toBe(80_000_00);
    expect(d.saved.spendingByCategory[0]).toMatchObject({ categoryId: FOOD });
    expect(d.currency!.accounts).toEqual([
      { accountId: 'mashreq', name: 'MASHREQ', currency: 'AED', amount: b.fxEffect },
    ]);
    expect(d.currency!.conversions).toBe(0);
    expect(d.unaccounted).toEqual({
      accounts: [{ accountId: 'hdfc', name: 'HDFC', amount: -1_000_00 }],
    });
  });

  it('has no market split for a tally stored before v0.41', () => {
    const tally = scenario();
    const { netInvestedOther: _, ...totals } = tally.totals;
    const stored = { ...tally, totals };
    const b = bridgeFromTally(stored, { opening: PREVIOUS_CLOSE });
    expect(bridgeBreakdown({ tally: stored, imported: null }, b).market).toBeNull();
  });
});

describe('netWorthBridge', () => {
  const figures: BridgeFigures = {
    month: M,
    opening: 1_00_000_00,
    closing: 90_000_00,
    income: 50_000_00,
    spending: 40_000_00,
    unaccountedSpend: 0,
    fxEffect: 0,
    marketGain: -20_000_00,
  };

  it('carries a negative market gain', () => {
    const b = netWorthBridge(figures);
    expect(b).toMatchObject({ saved: 10_000_00, marketGain: -20_000_00, residual: 0 });
    expect(Object.is(b.unaccounted, 0)).toBe(true);
  });

  it('has no residual without an opening', () => {
    const b = netWorthBridge({ ...figures, opening: null });
    expect(b.residual).toBeNull();
    expect(bridgeSentence(b, { money: rupees, openingLabel: '31 Oct' })).toBeNull();
  });
});

// ── From the months list ─────────────────────────────────────────────────────────────────────

const headline = (over: Partial<MonthHeadline>): MonthHeadline => ({
  totalCash: 0,
  income: 0,
  countedExpense: 0,
  netInvested: 0,
  fxEffect: 0,
  unaccountedSpend: 0,
  assetValue: null,
  marketGain: null,
  cashAssetEq: 0,
  ...over,
});

const item = (month: string, over: Partial<MonthListItem> = {}): MonthListItem => ({
  month,
  status: 'locked',
  lockedAt: '2026-12-01T00:00:00.000Z',
  kind: 'full',
  combinedInto: null,
  headline: null,
  ...over,
});

const items: MonthListItem[] = [
  item('2026-11', {
    headline: headline({
      income: 1_00_000_00,
      countedExpense: 40_000_00,
      unaccountedSpend: 2_000_00,
      fxEffect: -1_000_00,
      marketGain: 30_000_00,
      cashAssetEq: 10_87_000_00,
    }),
  }),
  item('2026-10', { headline: headline({ cashAssetEq: 10_00_000_00 }) }),
  item('2026-09', { status: 'open' }),
  item('2019-05', {
    kind: 'snapshot_only',
    headline: headline({
      income: 60_000_00,
      countedExpense: 30_000_00,
      unaccountedSpend: 5_000_00,
      marketGain: 10_000_00,
      cashAssetEq: 5_40_000_00,
    }),
  }),
  item('2019-04', { kind: 'snapshot_only', combinedInto: '2019-05' }),
  item('2019-03', { kind: 'snapshot_only', headline: headline({ cashAssetEq: 5_00_000_00 }) }),
];

describe('bridgeFromHeadlines', () => {
  it('runs from the previous stored month-end to this one', () => {
    const b = bridgeFromHeadlines(items, '2026-11');
    expect(b).toMatchObject({
      opening: 10_00_000_00,
      saved: 60_000_00,
      marketGain: 30_000_00,
      fxEffect: -1_000_00,
      unaccounted: -2_000_00,
      residual: 0,
      closing: 10_87_000_00,
      imported: false,
    });
  });

  it('has no Currency for an imported month, and skips the months combined into it', () => {
    const b = bridgeFromHeadlines(items, '2019-05');
    expect(b).toMatchObject({ opening: 5_00_000_00, fxEffect: null, notAvailable: ['currency'] });
    // 5,40,000 − 5,00,000 − 30,000 saved − 10,000 market + 5,000 unaccounted.
    expect(b.residual).toBe(5_000_00);
  });

  it('names the month whose month-end opens the bridge', () => {
    expect(bridgeOpeningMonth(items, '2026-11')).toBe('2026-10');
    expect(bridgeOpeningMonth(items, '2019-05')).toBe('2019-03');
    expect(bridgeOpeningMonth([], '2026-01')).toBe('2025-12');
  });

  it('has no opening after a month that is not closed, and nothing for an open month', () => {
    expect(bridgeFromHeadlines(items, '2026-10').opening).toBeNull();
    const open = bridgeFromHeadlines(items, '2026-09');
    expect(open).toMatchObject({ closing: null, saved: null, residual: null });
  });

  it('finds the latest stored month-end before the current month', () => {
    expect(latestMonthEnd(items, '2026-12')).toEqual({ month: '2026-11', value: 10_87_000_00 });
    expect(latestMonthEnd(items, '2026-11')).toEqual({ month: '2026-10', value: 10_00_000_00 });
    expect(latestMonthEnd([], '2026-12')).toBeNull();
  });
});

// ── The sentence ─────────────────────────────────────────────────────────────────────────────

/** A plain compact-ish formatter for the tests: "₹62K", "₹1.31L". */
function rupees(minor: number): string {
  const r = minor / 100;
  if (r >= 1_00_000) return `₹${+(r / 1_00_000).toFixed(2)}L`;
  if (r >= 1_000) return `₹${+(r / 1_000).toFixed(1)}K`;
  return `₹${r}`;
}

const sentence = (f: Partial<BridgeFigures>) =>
  bridgeSentence(
    netWorthBridge({
      month: '2026-12',
      opening: 1_21_60_000_00,
      closing: 1_21_60_000_00,
      income: 0,
      spending: 0,
      unaccountedSpend: 0,
      fxEffect: 0,
      marketGain: 0,
      ...f,
    }),
    { money: rupees, openingLabel: '30 Nov' },
  );

describe('bridgeSentence', () => {
  it('reads an increase so far', () => {
    expect(
      sentence({
        closing: 1_23_45_000_00,
        income: 1_00_000_00,
        spending: 38_000_00,
        marketGain: 1_31_000_00,
        fxEffect: -8_000_00,
        soFar: true,
      }),
    ).toBe('Up ₹1.85L so far: you saved ₹62K, investments gained ₹1.31L, currency −₹8K.');
  });

  it('reads a fall with what helped and what hurt', () => {
    expect(
      sentence({
        closing: 1_21_18_000_00,
        income: 1_00_000_00,
        spending: 35_000_00,
        marketGain: -98_000_00,
        fxEffect: -9_000_00,
      }),
    ).toBe('Down ₹42K: you saved ₹65K, but investments lost ₹98K and currency −₹9K.');
  });

  it('reads no change', () => {
    expect(sentence({})).toBe('No change since 30 Nov.');
  });

  it('names the three largest parts, unaccounted and other changes included', () => {
    expect(
      sentence({
        closing: 1_21_60_000_00 + 52_000_00,
        income: 60_000_00,
        spending: 0,
        unaccountedSpend: 5_000_00,
        fxEffect: 1_000_00,
        marketGain: -14_000_00,
      }),
    ).toBe('Up ₹52K: you saved ₹60K, investments lost ₹14K, other changes +₹10K.');
    expect(sentence({ closing: 1_21_60_000_00 - 5_000_00, unaccountedSpend: 5_000_00 })).toBe(
      'Down ₹5K: ₹5K unaccounted.',
    );
  });

  it('says what an imported month lacks', () => {
    expect(
      sentence({
        closing: 1_21_60_000_00 + 20_000_00,
        income: 20_000_00,
        fxEffect: null,
        imported: true,
      }),
    ).toBe('Up ₹20K: you saved ₹20K. Currency not available.');
  });
});

// ── History ──────────────────────────────────────────────────────────────────────────────────

describe('history', () => {
  it('lists every month from the start with gaps, and today as the live point', () => {
    const series = historySeries(items, {
      current: '2026-12',
      today: 11_00_000_00,
      from: '2026-08',
    });
    expect(series).toEqual([
      { month: '2026-08', value: null, live: null, closed: false, imported: false },
      { month: '2026-09', value: null, live: null, closed: false, imported: false },
      { month: '2026-10', value: 10_00_000_00, live: null, closed: true, imported: false },
      {
        month: '2026-11',
        value: 10_87_000_00,
        live: 10_87_000_00,
        closed: true,
        imported: false,
      },
      { month: '2026-12', value: null, live: 11_00_000_00, closed: false, imported: false },
    ]);
    const imported = historySeries(items, { current: '2026-12', today: null, from: '2019-03' });
    expect(imported.slice(0, 3).map((p) => [p.month, p.value, p.imported])).toEqual([
      ['2019-03', 5_00_000_00, true],
      ['2019-04', null, true],
      ['2019-05', 5_40_000_00, true],
    ]);
    expect(imported.at(-1)).toMatchObject({ month: '2026-12', live: null });
  });

  it('starts each range 1, 3 or 5 years back, never before the first stored month', () => {
    const first = firstStoredMonth(items);
    expect(first).toBe('2019-03');
    expect(rangeStart('1y', '2026-12', first)).toBe('2025-12');
    expect(rangeStart('3y', '2026-12', first)).toBe('2023-12');
    expect(rangeStart('5y', '2026-12', first)).toBe('2021-12');
    expect(rangeStart('all', '2026-12', first)).toBe('2019-03');
    expect(rangeStart('5y', '2026-12', '2025-06')).toBe('2025-06');
    expect(rangeStart('all', '2026-12', null)).toBe('2026-12');
  });
});
