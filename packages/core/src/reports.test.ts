import { describe, expect, it } from 'vitest';
import { USD_RATE, fromBase } from './fx';
import { bridgeFromHeadlines } from './net-worth-bridge';
import type { MonthListItem } from './tally';
import {
  buildReport,
  combinedMap,
  monthsBetween,
  reportMonthOf,
  reportMonthRange,
  reportSourceFrom,
  savingsRateBp,
  type ReportCloseRow,
  type ReportInput,
  type ReportMonth,
} from './reports';
import { ReportQuerySchema } from './report-query';

// Synthetic figures only (R10).
const close = (month: string, over: Partial<ReportCloseRow> = {}): ReportCloseRow => ({
  month,
  kind: 'snapshot_only',
  status: 'locked',
  combinedInto: null,
  totalCash: 100_000_00,
  income: 50_000_00,
  countedExpense: 30_000_00,
  netInvested: null,
  invested: 10_000_00,
  unaccountedSpend: 2_000_00,
  assetValue: 40_000_00,
  fxEffect: 0,
  marketGain: null,
  notes: null,
  ...over,
});

const input = (over: Partial<ReportInput> = {}): ReportInput => ({
  from: '2019-01',
  to: '2019-04',
  currentMonth: '2019-04',
  baseCurrency: 'INR',
  currency: 'INR',
  rates: {},
  closes: [],
  totals: [],
  categorySpend: [],
  merchantSpend: [],
  labelSpend: [],
  categories: [
    { id: 'food', name: 'Food' },
    { id: 'rent', name: 'Rent' },
  ],
  filtered: false,
  ...over,
});

const totals = (month: string, income: number, spending: number, unaccountedNet = 0) => ({
  month,
  income,
  spending,
  unaccountedNet,
  unconverted: 0,
});

describe('ReportQuerySchema', () => {
  it('accepts an open-ended or a bounded period and rejects a reversed or too long one', () => {
    expect(ReportQuerySchema.safeParse({}).success).toBe(true);
    expect(ReportQuerySchema.safeParse({ from: '2019-01', to: '2019-12' }).success).toBe(true);
    expect(ReportQuerySchema.parse({ currency: 'aed' }).currency).toBe('AED');
    expect(ReportQuerySchema.safeParse({ from: '2019-12', to: '2019-01' }).success).toBe(false);
    expect(ReportQuerySchema.safeParse({ from: '1990-01', to: '2019-01' }).success).toBe(false);
    expect(ReportQuerySchema.safeParse({ from: '2019-13' }).success).toBe(false);
  });
});

describe('month helpers', () => {
  it('lists months and folds a skipped month into the next', () => {
    expect(monthsBetween('2019-11', '2020-02')).toEqual([
      '2019-11',
      '2019-12',
      '2020-01',
      '2020-02',
    ]);
    const combined = combinedMap([close('2019-02', { combinedInto: '2019-03' }), close('2019-03')]);
    expect(reportMonthOf('2019-02', combined)).toBe('2019-03');
    expect(reportMonthOf('2019-03', combined)).toBe('2019-03');
    // A period starting at the month after the skipped one still reads the skipped month.
    expect(reportSourceFrom('2019-03', '2019-06', combined)).toBe('2019-02');
    expect(reportSourceFrom('2019-04', '2019-06', combined)).toBe('2019-04');
    expect(reportMonthRange({ month: '2019-03', combinedFrom: ['2019-02'] })).toEqual({
      from: '2019-02-01',
      to: '2019-03-31',
    });
  });

  it('rounds the savings rate in basis points, none when income ≤ 0', () => {
    expect(savingsRateBp(1, 3)).toBe(3333);
    expect(savingsRateBp(2, 3)).toBe(6667);
    expect(savingsRateBp(-5_000, 10_000)).toBe(-5000);
    expect(savingsRateBp(10, 0)).toBeNull();
    expect(savingsRateBp(10, -1)).toBeNull();
    expect(savingsRateBp(null, 100)).toBeNull();
  });
});

describe('buildReport: month figures (SPEC §6.9)', () => {
  it('an imported month: income from the sheet, Unaccounted = −Deficit, savings = ΔTC + Invested', () => {
    // Total Cash 82,000 → 100,000, Income 50,000, Invested 10,000, Counted 30,000:
    // Total Reduction = 82,000 + 50,000 − 100,000 = 32,000; Deficit = 10,000 + 30,000 − 32,000
    // = 8,000, so Unaccounted = −8,000; Savings = 50,000 − 30,000 + 8,000 = 28,000.
    const r = buildReport(
      input({
        closes: [close('2019-01', { unaccountedSpend: -8_000_00 })],
        totals: [totals('2019-01', 0, 30_000_00)],
      }),
    );
    const m = r.months[0]!;
    expect(m).toMatchObject({
      kind: 'imported',
      status: 'locked',
      income: 50_000_00,
      spending: 30_000_00,
      unaccountedRecorded: 0,
      unaccountedUnexplained: -8_000_00,
      savings: 28_000_00,
      savingsRateBp: 5600,
      netInvested: 10_000_00,
      totalCash: 100_000_00,
      cashAssetEq: 140_000_00,
    });
    expect(m.savings).toBe(100_000_00 - 82_000_00 + 10_000_00);
  });

  it('an edited imported month: more spending lowers Unaccounted, savings unchanged (v0.10)', () => {
    const r = buildReport(
      input({ closes: [close('2019-01')], totals: [totals('2019-01', 0, 31_500_00)] }),
    );
    expect(r.months[0]).toMatchObject({
      spending: 31_500_00,
      unaccountedUnexplained: 500_00,
      savings: 18_000_00,
    });
  });

  it('an unlocked imported month keeps its figures and savings rate', () => {
    const r = buildReport(
      input({
        closes: [close('2019-01', { status: 'open' })],
        totals: [totals('2019-01', 0, 30_000_00)],
      }),
    );
    expect(r.months[0]).toMatchObject({ status: 'open', savings: 18_000_00, savingsRateBp: 3600 });
  });

  it('a combined month has no figures; its spending counts in the next month', () => {
    const r = buildReport(
      input({
        closes: [
          close('2019-02', { combinedInto: '2019-03', totalCash: null }),
          close('2019-03', { countedExpense: 30_000_00 }),
        ],
        totals: [totals('2019-02', 0, 12_000_00), totals('2019-03', 0, 18_000_00)],
        categorySpend: [
          { month: '2019-02', key: 'food', spending: 12_000_00 },
          { month: '2019-03', key: 'food', spending: 8_000_00 },
          { month: '2019-03', key: 'rent', spending: 10_000_00 },
        ],
      }),
    );
    const [feb, mar] = [r.months[1]!, r.months[2]!];
    expect(feb).toMatchObject({ combinedInto: '2019-03', spending: null, income: null });
    expect(feb.spendingByCategory).toEqual([]);
    expect(mar).toMatchObject({ combinedFrom: ['2019-02'], spending: 30_000_00 });
    expect(mar.unaccountedUnexplained).toBe(2_000_00);
    expect(mar.spendingByCategory).toEqual([
      { categoryId: 'food', amount: 20_000_00 },
      { categoryId: 'rent', amount: 10_000_00 },
    ]);
    expect(r.categories.map((c) => [c.name, c.amount])).toEqual([
      ['Food', 20_000_00],
      ['Rent', 10_000_00],
    ]);
  });

  it('a live locked month: recorded gaps inside spending, the stored unexplained rest', () => {
    // Tally: prev TC 60,000 → TC 70,000; Net invested 5,000; FX gain 300; the tally's
    // Unaccounted spend = Implied spend − Counted = (60,000 + 40,000 − 70,000 − 5,000 + 300)
    // − 24,000 = 1,300.
    const r = buildReport(
      input({
        closes: [
          close('2019-01', {
            kind: 'full',
            totalCash: 70_000_00,
            netInvested: 5_000_00,
            unaccountedSpend: 1_300_00,
            assetValue: 5_000_00,
          }),
        ],
        totals: [totals('2019-01', 40_000_00, 24_000_00, 700_00)],
      }),
    );
    const m = r.months[0]!;
    expect(m).toMatchObject({
      kind: 'live',
      income: 40_000_00,
      spending: 24_000_00,
      unaccountedRecorded: 700_00,
      unaccountedUnexplained: 1_300_00,
      netInvested: 5_000_00,
      totalCash: 70_000_00,
      cashAssetEq: 75_000_00,
    });
    // Savings = ΔTotal Cash + Net invested − FX effect.
    expect(m.savings).toBe(70_000_00 - 60_000_00 + 5_000_00 - 300_00);
    expect(m.savingsRateBp).toBe(3675);
  });

  it('a live open month and the current month: income and spending only', () => {
    const r = buildReport(
      input({
        closes: [close('2019-03', { kind: 'full', status: 'open', totalCash: null })],
        totals: [totals('2019-03', 10_000_00, 4_000_00), totals('2019-04', 1_000_00, 500_00)],
      }),
    );
    for (const m of [r.months[2]!, r.months[3]!]) {
      expect(m.kind).toBe('live');
      expect(m.status).toBe('open');
      expect(m.savings).toBeNull();
      expect(m.savingsRateBp).toBeNull();
      expect(m.unaccountedUnexplained).toBeNull();
      expect(m.totalCash).toBeNull();
    }
    expect(r.months[3]).toMatchObject({ current: true, income: 1_000_00, spending: 500_00 });
    // A month with no close and no rows: zeros, open.
    expect(r.months[0]).toMatchObject({ income: 0, spending: 0, status: 'open' });
  });

  it('no savings rate when income ≤ 0', () => {
    const r = buildReport(
      input({
        closes: [close('2019-01', { income: 0 })],
        totals: [totals('2019-01', 0, 30_000_00)],
      }),
    );
    expect(r.months[0]!.savings).toBe(-32_000_00);
    expect(r.months[0]!.savingsRateBp).toBeNull();
  });

  it('period totals; the savings rate over the months that have savings', () => {
    const r = buildReport(
      input({
        closes: [close('2019-01')],
        totals: [totals('2019-01', 0, 30_000_00), totals('2019-02', 20_000_00, 5_000_00)],
      }),
    );
    expect(r.totals).toEqual({
      income: 70_000_00,
      spending: 35_000_00,
      unaccountedRecorded: 0,
      unaccountedUnexplained: 2_000_00,
      savings: 18_000_00,
      savingsRateBp: 3600,
    });
  });
});

describe('buildReport: merchants and labels', () => {
  it('top merchants, rows without a merchant counted apart; labels by total', () => {
    const r = buildReport(
      input({
        merchantSpend: [
          { month: '2019-01', key: 'cafe x', name: 'Cafe X', spending: 300_00, count: 3 },
          { month: '2019-02', key: 'cafe x', name: 'CAFE X', spending: 200_00, count: 1 },
          { month: '2019-02', key: 'shop', name: 'Shop', spending: 900_00, count: 2 },
          { month: '2019-02', key: null, name: null, spending: 50_00, count: 4 },
          { month: '2018-12', key: 'shop', name: 'Shop', spending: 1_00, count: 1 }, // outside
        ],
        labelSpend: [
          { month: '2019-01', key: 'trip', name: 'Trip', spending: 1_000_00 },
          { month: '2019-03', key: 'trip', name: 'Trip', spending: -100_00 },
          { month: '2019-03', key: 'party', name: 'Party', spending: 2_000_00 },
        ],
      }),
    );
    expect(r.merchants).toEqual([
      { key: 'shop', name: 'Shop', amount: 900_00, count: 2 },
      { key: 'cafe x', name: 'Cafe X', amount: 500_00, count: 4 },
    ]);
    expect(r.noMerchant).toEqual({ amount: 50_00, count: 4 });
    expect(r.labels).toEqual([
      { labelId: 'party', name: 'Party', amount: 2_000_00 },
      { labelId: 'trip', name: 'Trip', amount: 900_00 },
    ]);
  });
});

describe('buildReport: currency view', () => {
  // "1 AED = 20 INR" in January, 25 in February.
  const rates = { '2019-01': 20 * USD_RATE, '2019-02': 25 * USD_RATE };

  it('converts each month at its own rate; period totals = Σ converted months', () => {
    const r = buildReport(
      input({
        to: '2019-02',
        currency: 'AED',
        rates,
        closes: [close('2019-01'), close('2019-02')],
        totals: [totals('2019-01', 0, 30_000_00), totals('2019-02', 0, 30_000_00)],
        categorySpend: [
          { month: '2019-01', key: 'food', spending: 30_000_00 },
          { month: '2019-02', key: 'food', spending: 30_000_00 },
        ],
        labelSpend: [
          { month: '2019-01', key: 'trip', name: 'Trip', spending: 1_00 },
          { month: '2019-02', key: 'trip', name: 'Trip', spending: 1_00 },
        ],
      }),
    );
    const [jan, feb] = r.months as [(typeof r.months)[0], (typeof r.months)[0]];
    expect(jan).toMatchObject({ rate: 20 * USD_RATE, income: 2_500_00, totalCash: 5_000_00 });
    expect(feb).toMatchObject({ rate: 25 * USD_RATE, income: 2_000_00, totalCash: 4_000_00 });
    expect(jan.savingsRateBp).toBe(3600);
    expect(feb.savingsRateBp).toBe(3600);
    expect(r.totals.income).toBe(4_500_00);
    expect(r.totals.savingsRateBp).toBe(3600);
    expect(r.categories[0]!.amount).toBe(1_500_00 + 1_200_00);
    // ₹1 → 0.05 AED and 0.04 AED: rounded per month, then summed.
    expect(r.labels[0]!.amount).toBe(5 + 4);
  });

  it('a month with figures and no rate is listed, its figures null', () => {
    const r = buildReport(
      input({
        currency: 'AED',
        rates: { '2019-01': 20 * USD_RATE },
        totals: [totals('2019-01', 100_00, 0), totals('2019-02', 100_00, 0)],
      }),
    );
    expect(r.missingRates).toEqual(['2019-02']);
    expect(r.months[1]!.income).toBeNull();
    expect(r.months[0]!.income).toBe(5_00);
    // Months with nothing in them don't need a rate.
    expect(r.months[2]!.income).toBe(0);
  });
});

describe('buildReport: net worth drivers (U13)', () => {
  // A live locked month: Total Cash + Asset Value at both ends, the tally's figures stored at lock.
  const live = (month: string, over: Partial<ReportCloseRow> = {}) =>
    close(month, {
      kind: 'full',
      totalCash: 70_000_00,
      income: 40_000_00,
      countedExpense: 24_000_00,
      netInvested: 5_000_00,
      unaccountedSpend: 1_300_00,
      assetValue: 30_000_00,
      fxEffect: 300_00,
      marketGain: 2_000_00,
      ...over,
    });

  it('a locked live month: the stored FX effect and market gain, and a bridge that adds up', () => {
    const closes = [
      live('2018-12', { totalCash: 60_000_00, assetValue: 22_000_00 }),
      live('2019-01'),
    ];
    const r = buildReport(input({ to: '2019-01', closes }));
    const jan = r.months[0]!;
    expect(jan).toMatchObject({ fxEffect: 300_00, marketGain: 2_000_00, cashAssetEq: 100_000_00 });
    // The first month of the period opens at December's figure, a close outside the period.
    const b = jan.bridge!;
    expect(b).toMatchObject({
      opening: 82_000_00,
      closing: 100_000_00,
      saved: 16_000_00,
      marketGain: 2_000_00,
      fxEffect: 300_00,
      unaccounted: -1_300_00,
      notAvailable: [],
    });
    expect(b.opening! + b.saved! + b.marketGain! + b.fxEffect! + b.unaccounted! + b.residual!).toBe(
      b.closing,
    );
    // The same bridge as U11's, built from the months list's headlines.
    const items: MonthListItem[] = closes.map((c) => ({
      month: c.month,
      status: c.status,
      lockedAt: null,
      kind: c.kind,
      combinedInto: c.combinedInto,
      headline: {
        totalCash: c.totalCash!,
        income: c.income!,
        countedExpense: c.countedExpense!,
        netInvested: c.netInvested!,
        fxEffect: c.fxEffect!,
        unaccountedSpend: c.unaccountedSpend!,
        assetValue: c.assetValue,
        marketGain: c.marketGain,
        cashAssetEq: c.totalCash! + c.assetValue!,
      },
    }));
    expect(b).toEqual(bridgeFromHeadlines(items, '2019-01'));
  });

  it('an imported month: no FX effect, its market gain kept, Currency not available', () => {
    const r = buildReport(
      input({
        to: '2019-02',
        closes: [close('2019-01'), close('2019-02', { marketGain: 1_500_00, fxEffect: 0 })],
      }),
    );
    const feb = r.months[1]!;
    expect(feb).toMatchObject({ fxEffect: null, marketGain: 1_500_00 });
    expect(feb.bridge).toMatchObject({ imported: true, fxEffect: null, opening: 140_000_00 });
    expect(feb.bridge!.notAvailable).toContain('currency');
  });

  it('a month combined into the next: the next one opens at the month before it', () => {
    const r = buildReport(
      input({
        from: '2019-03',
        to: '2019-04',
        closes: [
          close('2019-02', { totalCash: 90_000_00 }),
          close('2019-03', { combinedInto: '2019-04', totalCash: null }),
          close('2019-04'),
        ],
      }),
    );
    expect(r.months[0]!.bridge).toBeNull();
    expect(r.months[1]!.bridge!.opening).toBe(130_000_00);
  });

  it('an open month has none; a month whose previous month has no figure opens at null', () => {
    const r = buildReport(
      input({
        to: '2019-03',
        closes: [live('2019-02'), live('2019-03', { status: 'open', totalCash: null })],
      }),
    );
    const [jan, feb, mar] = r.months as [ReportMonth, ReportMonth, ReportMonth];
    expect(jan.bridge).toBeNull();
    expect(feb.bridge).toMatchObject({ opening: null, residual: null, closing: 100_000_00 });
    expect(mar).toMatchObject({ bridge: null, fxEffect: null, marketGain: null });
    expect(r.firstMonth).toBeNull();
    expect(buildReport(input({ firstMonth: '2018-07' })).firstMonth).toBe('2018-07');
  });

  it('the currency view converts the bridge at the month’s rate and it still adds up', () => {
    const rates = { '2019-01': 3 * USD_RATE };
    const r = buildReport(
      input({
        to: '2019-01',
        currency: 'AED',
        rates,
        closes: [live('2018-12', { totalCash: 60_000_01 }), live('2019-01', { fxEffect: 1_00 })],
      }),
    );
    const b = r.months[0]!.bridge!;
    expect(r.months[0]).toMatchObject({ fxEffect: 33, marketGain: 666_67 });
    expect(b.closing).toBe(r.months[0]!.cashAssetEq);
    expect(b.opening! + b.saved! + b.marketGain! + b.fxEffect! + b.unaccounted! + b.residual!).toBe(
      b.closing,
    );
    // Without a rate: no figures, no bridge, the month listed.
    const none = buildReport(
      input({ to: '2019-01', currency: 'AED', closes: [live('2018-12'), live('2019-01')] }),
    );
    expect(none.months[0]).toMatchObject({ bridge: null, fxEffect: null, cashAssetEq: null });
    expect(none.missingRates).toEqual(['2019-01']);
  });
});

describe('fromBase', () => {
  it('inverts a "1 target = x base" rate, rounding half away from zero', () => {
    expect(fromBase(22_50, 22.5 * USD_RATE, 'INR', 'AED')).toBe(1_00);
    expect(fromBase(1_00, 3 * USD_RATE, 'INR', 'AED')).toBe(33);
    expect(fromBase(-1_50, 3 * USD_RATE, 'INR', 'AED')).toBe(-50);
    expect(fromBase(-1_49, 2 * USD_RATE, 'INR', 'AED')).toBe(-75);
    // To a currency without minor units: ₹150.00 at 1 JPY = 0.6 INR → ¥250.
    expect(fromBase(150_00, 0.6 * USD_RATE, 'INR', 'JPY')).toBe(250);
    expect(fromBase(5, 1, 'INR', 'INR')).toBe(5);
  });
});
