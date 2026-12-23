import { describe, expect, it } from 'vitest';
import { addMonths } from './dates';
import { netWorthBridge } from './net-worth-bridge';
import { monthsBetween, type ReportMonth } from './reports';
import {
  comparisonSpan,
  compareFigure,
  elapsed,
  netWorthSeries,
  parseStatsPeriod,
  perMonth,
  periodRange,
  previousLabel,
  previousSpan,
  rollingAverage,
  statsPeriodTitle,
  statsSummary,
  topDrivers,
  type StatsPeriod,
  type StatsSummaryInput,
} from './stats';

// Synthetic figures only (R10).
const rm = (month: string, over: Partial<ReportMonth> = {}): ReportMonth => ({
  month,
  kind: 'live',
  status: 'locked',
  current: false,
  combinedInto: null,
  combinedFrom: [],
  income: 100_000_00,
  spending: 50_000_00,
  unaccountedRecorded: 0,
  unaccountedUnexplained: 0,
  savings: 50_000_00,
  savingsRateBp: 5000,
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

/** Months `from`…`to`, each from `make` (defaults otherwise). */
const series = (from: string, to: string, make: (m: string) => Partial<ReportMonth> = () => ({})) =>
  monthsBetween(from, to).map((m) => rm(m, make(m)));

describe('periods', () => {
  it('reads the URL: legacy `year` is YTD, anything unknown 12M', () => {
    expect(parseStatsPeriod('year')).toBe('ytd');
    expect(parseStatsPeriod('fy')).toBe('fy');
    expect(parseStatsPeriod('weekly')).toBe('12m');
    expect(parseStatsPeriod(null)).toBe('12m');
  });

  it('each period on 15 Dec 2026', () => {
    const r = (p: StatsPeriod) => periodRange(p, '2026-12');
    expect(r('1m')).toEqual({ from: '2026-12', to: '2026-12' });
    expect(r('3m')).toEqual({ from: '2026-10', to: '2026-12' });
    expect(r('12m')).toEqual({ from: '2026-01', to: '2026-12' });
    expect(r('ytd')).toEqual({ from: '2026-01', to: '2026-12' });
    expect(r('fy')).toEqual({ from: '2026-04', to: '2026-12' });
    expect(r('all')).toEqual({ from: undefined, to: '2026-12' });
    expect(r('custom')).toEqual({ from: '2026-01', to: '2026-12' });
  });

  it('the financial year turns on 1 April; the calendar year on 1 January', () => {
    expect(periodRange('fy', '2027-03')).toEqual({ from: '2026-04', to: '2027-03' });
    expect(periodRange('fy', '2027-04')).toEqual({ from: '2027-04', to: '2027-04' });
    expect(periodRange('ytd', '2027-01')).toEqual({ from: '2027-01', to: '2027-01' });
    expect(periodRange('fy', '2027-01')).toEqual({ from: '2026-04', to: '2027-01' });
  });

  it('custom months: swapped, never past the current month, at most a report long', () => {
    const c = (from?: string, to?: string) => periodRange('custom', '2026-12', { from, to });
    expect(c('2019-06', '2019-01')).toEqual({ from: '2019-01', to: '2019-06' });
    expect(c('2026-10', '2027-05')).toEqual({ from: '2026-10', to: '2026-12' });
    expect(c('bad', '2019-06')).toEqual({ from: '2019-06', to: '2026-01' });
    expect(c('1990-01', '2026-12')).toEqual({ from: '2007-01', to: '2026-12' });
  });

  it('titles', () => {
    const t = (p: StatsPeriod, from: string | undefined, to = '2026-12') =>
      statsPeriodTitle(p, { from, to });
    expect(t('1m', '2026-12')).toBe('This month');
    expect(t('3m', '2026-10')).toBe('Last 3 months');
    expect(t('12m', '2026-01')).toBe('Last 12 months');
    expect(t('ytd', '2026-01')).toBe('2026 so far');
    expect(t('fy', '2026-04')).toBe('FY 2026–27 so far');
    expect(t('fy', '2026-04', '2027-03')).toBe('FY 2026–27 so far');
    expect(t('all', undefined)).toBe('All time');
    expect(t('custom', '2019-01', '2019-06')).toBe('Jan 2019 – Jun 2019');
    expect(t('custom', '2019-02', '2019-02')).toBe('Feb 2019');
  });

  it('the previous span and the comparison request, per period', () => {
    const at = (p: StatsPeriod) => {
      const range = periodRange(p, '2026-12', { from: '2019-01', to: '2019-06' });
      return { previous: previousSpan(p, range), compare: comparisonSpan(p, range) };
    };
    expect(at('1m')).toEqual({
      previous: { from: '2026-11', to: '2026-11' },
      compare: { from: '2025-11', to: '2026-11' },
    });
    expect(at('3m')).toEqual({
      previous: { from: '2026-07', to: '2026-09' },
      compare: { from: '2025-09', to: '2026-09' },
    });
    expect(at('12m')).toEqual({
      previous: { from: '2025-01', to: '2025-12' },
      compare: { from: '2024-12', to: '2025-12' },
    });
    expect(at('ytd')).toEqual({
      previous: { from: '2025-01', to: '2025-12' },
      compare: { from: '2024-12', to: '2025-12' },
    });
    expect(at('fy')).toEqual({
      previous: { from: '2025-04', to: '2025-12' },
      compare: { from: '2025-03', to: '2026-03' },
    });
    expect(at('custom')).toEqual({
      previous: { from: '2018-07', to: '2018-12' },
      compare: { from: '2017-12', to: '2018-12' },
    });
    expect(at('all')).toEqual({ previous: null, compare: null });
    // Longer than 12 months: the comparison covers the whole previous span.
    const long = { from: '2017-01', to: '2018-12' };
    expect(previousSpan('custom', long)).toEqual({ from: '2015-01', to: '2016-12' });
    expect(comparisonSpan('custom', long)).toEqual({ from: '2014-12', to: '2016-12' });
  });

  it('labels the previous span', () => {
    expect(previousLabel('12m', { from: '2025-01', to: '2025-12' })).toBe('vs previous 12 months');
    expect(previousLabel('1m', { from: '2026-11', to: '2026-11' })).toBe('vs Nov 2026');
    expect(previousLabel('custom', { from: '2019-01', to: '2019-01' })).toBe('vs Jan 2019');
    expect(previousLabel('ytd', { from: '2025-01', to: '2025-12' })).toBe('vs 2025');
    expect(previousLabel('fy', { from: '2025-04', to: '2025-12' })).toBe('vs FY 2025–26');
    expect(previousLabel('custom', { from: '2018-07', to: '2018-12' })).toBe(
      'vs Jul 2018 – Dec 2018',
    );
  });

  it('elapsed time: whole months, plus today’s share of the current one', () => {
    expect(elapsed({ from: '2026-10', to: '2026-12' }, '2026-12', '2026-12-15')).toEqual({
      months: 2,
      partial: { day: 15, days: 31 },
    });
    expect(elapsed({ from: '2019-01', to: '2019-06' }, '2026-12', '2026-12-15')).toEqual({
      months: 6,
      partial: null,
    });
    expect(perMonth(1_000, { months: 1, partial: { day: 15, days: 30 } })).toBe(667);
    expect(perMonth(1_200, { months: 12, partial: null })).toBe(100);
  });
});

describe('compareFigure', () => {
  it('the change in basis points, rounded half away from zero; none against 0 or nothing', () => {
    expect(compareFigure({ value: 91_500_00, previous: 90_000_00 }).changeBp).toBe(167);
    expect(compareFigure({ value: 80, previous: 100 }).changeBp).toBe(-2000);
    expect(compareFigure({ value: 1, previous: 0 }).changeBp).toBeNull();
    expect(compareFigure({ value: 1, previous: null }).changeBp).toBeNull();
    expect(compareFigure({ value: null, previous: 5 }).changeBp).toBeNull();
    // A negative previous figure: the change is against its size.
    expect(compareFigure({ value: -50, previous: -100 }).changeBp).toBe(5000);
    expect(compareFigure({ value: 3, previous: 2, average: 1 })).toEqual({
      value: 3,
      previous: 2,
      average: 1,
      changeBp: 5000,
    });
  });
});

describe('statsSummary', () => {
  /** A summary over `months` (period and comparison months in one list). */
  const summary = (
    all: ReportMonth[],
    over: Partial<StatsSummaryInput> & { period: StatsPeriod; range: { from: string; to: string } },
  ) =>
    statsSummary({
      months: all.filter((m) => m.month >= over.range.from && m.month <= over.range.to),
      compare: all.filter((m) => m.month < over.range.from),
      current: '2026-12',
      today: '2026-12-15',
      firstMonth: all[0]!.month,
      ...over,
    });

  it('a complete period: plain changes, the average over the 12 months before', () => {
    const spend: Record<string, number> = {
      '2026-07': 60_000_00,
      '2026-08': 70_000_00,
      '2026-09': 80_000_00,
    };
    const months = series('2025-01', '2026-09', (m) => ({ spending: spend[m] ?? 50_000_00 }));
    const s = summary(months, { period: 'custom', range: { from: '2026-07', to: '2026-09' } });
    expect(s.partial).toBe(false);
    expect(s.averageShown).toBe(true);
    expect(s.previous).toEqual({ from: '2026-04', to: '2026-06' });
    expect(s.spending).toEqual({
      value: 210_000_00,
      previous: 150_000_00,
      average: 150_000_00,
      changeBp: 4000,
    });
    expect(s.income).toMatchObject({ value: 300_000_00, previous: 300_000_00, changeBp: 0 });
  });

  it('the current month on day 15 of 30: the previous month counts half', () => {
    const months = series('2025-01', '2026-11', (m) =>
      m === '2026-11'
        ? { current: true, status: 'open', spending: 30_000_00, savings: null, savingsRateBp: null }
        : {},
    );
    const s = summary(months, {
      period: '1m',
      range: { from: '2026-11', to: '2026-11' },
      current: '2026-11',
      today: '2026-11-15',
    });
    expect(s.partial).toBe(true);
    expect(s.elapsed).toEqual({ months: 0, partial: { day: 15, days: 30 } });
    expect(s.spending).toEqual({
      value: 30_000_00,
      previous: 25_000_00,
      average: 25_000_00,
      changeBp: 2000,
    });
    expect(s.income.previous).toBe(50_000_00);
    // No closed month in the period: nothing saved to compare.
    expect(s.saved).toMatchObject({ value: null, previous: null });
    expect(s.savingsRate.valueBp).toBeNull();
  });

  it('YTD: the same months last year, its last one prorated', () => {
    const months = series('2024-12', '2026-03', (m) =>
      m >= '2026-01'
        ? { spending: m === '2026-03' ? 20_000_00 : 40_000_00, current: m === '2026-03' }
        : { spending: 31_000_00 },
    );
    const s = summary(months, {
      period: 'ytd',
      range: { from: '2026-01', to: '2026-03' },
      current: '2026-03',
      today: '2026-03-10',
    });
    expect(s.previous).toEqual({ from: '2025-01', to: '2025-03' });
    // 31,000 + 31,000 + 31,000 × 10 ÷ 31.
    expect(s.spending).toMatchObject({ value: 100_000_00, previous: 72_000_00, changeBp: 3889 });
    // The average: 31,000 a month × 2 10⁄31 months.
    expect(s.spending.average).toBe(72_000_00);
  });

  it('no comparison before the first month with data; an average needs 3 months', () => {
    const months = series('2026-05', '2026-09');
    const s = summary(months, { period: 'custom', range: { from: '2026-07', to: '2026-09' } });
    expect(s.previous).toBeNull();
    expect(s.spending).toEqual({
      value: 150_000_00,
      previous: null,
      average: null,
      changeBp: null,
    });
    expect(s.saved.average).toBeNull();
    expect(s.savingsRate.averageBp).toBeNull();
  });

  it('Saved over the closed months only, against the same months before', () => {
    const months = series('2025-01', '2026-12', (m) => {
      if (m === '2026-12')
        return { current: true, status: 'open', savings: null, savingsRateBp: null };
      if (m >= '2026-10') return { savings: 40_000_00 };
      if (m >= '2026-07') return { savings: 30_000_00 };
      return {};
    });
    const s = summary(months, { period: '3m', range: { from: '2026-10', to: '2026-12' } });
    expect(s.saved).toMatchObject({ value: 80_000_00, previous: 60_000_00, changeBp: 3333 });
    // The 12 months before saved ₹45,000 a month (9 × ₹50,000 and 3 × ₹30,000); two are closed.
    expect(s.saved.average).toBe(90_000_00);
    expect(s.savingsRate).toEqual({
      valueBp: 4000,
      previousBp: 3000,
      averageBp: 4500,
      changePts: 1000,
    });
  });

  it('net worth: from the month-end before the period to the latest one in it', () => {
    const cae: Record<string, number> = {
      '2025-06': 800_000_00,
      '2026-03': 1_000_000_00,
      '2026-06': 1_100_000_00,
      '2026-09': 1_250_000_00,
    };
    const months = series('2025-05', '2026-09', (m) => ({ cashAssetEq: cae[m] ?? null }));
    const s = summary(months, { period: 'custom', range: { from: '2026-07', to: '2026-09' } });
    expect(s.netWorth).toEqual({
      change: {
        value: 150_000_00,
        previous: 100_000_00,
        // (11,00,000 − 8,00,000) ÷ 12 × 3.
        average: 75_000_00,
        changeBp: 5000,
      },
      from: '2026-06',
      to: '2026-09',
      missing: null,
    });
    // Without the month-end before the period there is no change.
    const gap = series('2025-05', '2026-09', (m) =>
      m === '2026-06' ? {} : { cashAssetEq: cae[m] ?? null },
    );
    const g = summary(gap, { period: 'custom', range: { from: '2026-07', to: '2026-09' } });
    expect(g.netWorth).toMatchObject({
      change: { value: null },
      from: null,
      to: null,
      missing: '2026-06',
    });
    // No month-end in the period at all: nothing is missing in particular.
    const none = series('2025-05', '2026-09', (m) =>
      m <= '2026-06' ? { cashAssetEq: cae[m] ?? null } : {},
    );
    const n = summary(none, { period: 'custom', range: { from: '2026-07', to: '2026-09' } });
    expect(n.netWorth).toMatchObject({ change: { value: null }, missing: null });
  });

  it('All: no previous span and no average; net worth from the first month-end', () => {
    const months = series('2026-01', '2026-12', (m) => ({
      cashAssetEq: m <= '2026-11' ? 1_000_000_00 + Number(m.slice(5)) * 10_000_00 : null,
      current: m === '2026-12',
    }));
    const s = summary(months, { period: 'all', range: { from: '2026-01', to: '2026-12' } });
    expect(s.previous).toBeNull();
    expect(s.averageShown).toBe(false);
    expect(s.income).toMatchObject({ previous: null, average: null, changeBp: null });
    expect(s.netWorth).toMatchObject({
      change: { value: 100_000_00, previous: null },
      from: '2026-01',
      to: '2026-11',
    });
  });

  it('with a filter: only the filtered spending, from the categories', () => {
    const months = series('2025-01', '2026-09', (m) => ({
      spendingByCategory: [{ categoryId: 'food', amount: m >= '2026-07' ? 2_000_00 : 1_000_00 }],
    }));
    const s = summary(months, {
      period: 'custom',
      range: { from: '2026-07', to: '2026-09' },
      filtered: true,
    });
    expect(s.spending).toEqual({
      value: 6_000_00,
      previous: 3_000_00,
      average: 3_000_00,
      changeBp: 10_000,
    });
    expect(s.income.value).toBeNull();
    expect(s.netWorth).toBeNull();
  });
});

describe('rollingAverage', () => {
  it('the 12 months ending with each month, from the first month with data, not the current one', () => {
    const months = [
      ...series('2026-01', '2026-03', (m) => ({ spending: Number(m.slice(5)) * 1_000 })),
      rm('2026-04', { spending: 9_999, current: true }),
    ];
    const out = rollingAverage(months, 'spending', '2026-01');
    expect(out.map((p) => p.value)).toEqual([null, null, 2_000, 2_000]);
    // A gap before the first month with data doesn't count as zero.
    const early = rollingAverage(
      [rm('2025-12', { spending: 0 }), ...months],
      'spending',
      '2026-01',
    );
    expect(early.at(-1)!.value).toBe(2_000);
    // The savings rate: Σ savings ÷ Σ income over the months that have savings.
    const rate = rollingAverage(
      series('2026-01', '2026-04', (m) =>
        m === '2026-02' ? { savings: null } : { savings: 20_000_00 },
      ),
      'savingsRateBp',
      '2026-01',
    );
    expect(rate.map((p) => p.value)).toEqual([null, null, null, 2000]);
    // A 3-month window drops older months.
    const short = rollingAverage(
      series('2026-01', '2026-05', (m) => ({ income: Number(m.slice(5)) })),
      'income',
      '2026-01',
      3,
    );
    expect(short.map((p) => p.value)).toEqual([null, null, 2, 3, 4]);
  });
});

describe('topDrivers', () => {
  it('by the size of the change, then the amount; a key on one side only counts 0 on the other', () => {
    const drivers = topDrivers(
      [
        { key: 'food', amount: 9_000 },
        { key: 'rent', amount: 20_000 },
        { key: 'fuel', amount: 1_000 },
        { key: 'gifts', amount: 3_000 },
      ],
      [
        { key: 'food', amount: 6_000 },
        { key: 'rent', amount: 20_000 },
        { key: 'travel', amount: 5_000 },
        { key: 'gifts', amount: 0 },
      ],
    );
    expect(drivers).toEqual([
      { key: 'travel', amount: 0, previous: 5_000, delta: -5_000 },
      { key: 'food', amount: 9_000, previous: 6_000, delta: 3_000 },
      { key: 'gifts', amount: 3_000, previous: 0, delta: 3_000 },
    ]);
    expect(topDrivers([{ key: null, amount: 5 }], [], 1)).toEqual([
      { key: null, amount: 5, previous: 0, delta: 5 },
    ]);
  });
});

describe('netWorthSeries', () => {
  it('each month’s figure and drivers; imported without currency, open months not closed', () => {
    const imported = netWorthBridge({
      month: '2019-02',
      opening: 1_000,
      closing: 1_500,
      income: 900,
      spending: 300,
      unaccountedSpend: 50,
      fxEffect: null,
      marketGain: 20,
      imported: true,
    });
    const points = netWorthSeries([
      rm('2019-01', { combinedInto: '2019-02' }),
      rm('2019-02', {
        kind: 'imported',
        cashAssetEq: 1_500,
        totalCash: 1_200,
        bridge: imported,
      }),
      rm(addMonths('2019-02', 1), { status: 'open', current: true }),
    ]);
    expect(points).toEqual([
      {
        month: '2019-02',
        closing: 1_500,
        totalCash: 1_200,
        opening: 1_000,
        saved: 600,
        market: 20,
        currency: null,
        unaccounted: -50,
        start: 0,
        other: -70,
        change: 500,
        imported: true,
        closed: true,
      },
      {
        month: '2019-03',
        closing: null,
        totalCash: null,
        opening: null,
        saved: null,
        market: null,
        currency: null,
        unaccounted: null,
        start: null,
        other: null,
        change: null,
        imported: false,
        closed: false,
      },
    ]);
  });
});
