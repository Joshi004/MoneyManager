import type { ReportMonth } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { bucketMonths } from './report-view';
import {
  activeKey,
  bucketRateBp,
  bucketSpan,
  bucketText,
  changeView,
  formatChangePct,
  formatChangePts,
  importedRuns,
  monthCellText,
  selectedBucket,
} from './stats-view';

const month = (m: string, over: Partial<ReportMonth> = {}): ReportMonth => ({
  month: m,
  kind: 'live',
  status: 'open',
  current: false,
  combinedInto: null,
  combinedFrom: [],
  income: 100,
  spending: 50,
  unaccountedRecorded: 0,
  unaccountedUnexplained: null,
  savings: null,
  savingsRateBp: null,
  netInvested: null,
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

const imported = (m: string, over: Partial<ReportMonth> = {}) =>
  month(m, { kind: 'imported', status: 'locked', ...over });

describe('month cells', () => {
  it('names a month with its notes, a quarter by its label', () => {
    expect(monthCellText(imported('2019-01'))).toBe('Jan 2019 · imported');
    expect(monthCellText(month('2026-12', { current: true }))).toBe('Dec 2026 · so far');
    const [q] = bucketMonths([month('2019-01'), month('2019-02')], true);
    expect(bucketText(q!)).toBe('Q1 2019');
    const [m] = bucketMonths([imported('2019-02')], false);
    expect(bucketText(m!)).toBe('Feb 2019 · imported');
  });
});

describe('selectedBucket and bucketSpan', () => {
  const months = [
    imported('2019-01'),
    imported('2019-03', { combinedInto: '2019-04', income: null, spending: null }),
    imported('2019-04', { combinedFrom: ['2019-03'] }),
    month('2019-05'),
  ];
  it('finds a bar by key, or a month inside a quarter; null outside the period', () => {
    const monthly = bucketMonths(months, false);
    expect(selectedBucket(monthly, months, '2019-04')?.from).toBe('2019-03-01');
    expect(selectedBucket(monthly, months, '2019-03')).toBeNull();
    expect(selectedBucket(monthly, months, '2020-01')).toBeNull();
    expect(selectedBucket(monthly, months, undefined)).toBeNull();
    const quarters = bucketMonths(months, true);
    expect(selectedBucket(quarters, months, '2019-Q2')?.months.map((m) => m.month)).toEqual([
      '2019-04',
      '2019-05',
    ]);
    expect(selectedBucket(quarters, months, '2019-05')?.key).toBe('2019-05');
  });

  it('spans a bar’s months in the report, combined ones included', () => {
    const quarters = bucketMonths(months, true);
    expect(bucketSpan(quarters[0]!, months)).toEqual({ from: '2019-01', to: '2019-03' });
    expect(bucketSpan(bucketMonths([months[2]!], false)[0]!, months)).toEqual({
      from: '2019-03',
      to: '2019-04',
    });
  });
});

describe('bucketRateBp', () => {
  it('rates a bar over its months with savings', () => {
    const [q] = bucketMonths(
      [
        imported('2019-01', { income: 1000, savings: 300 }),
        imported('2019-02', { income: 1000, savings: 100 }),
        month('2019-03', { income: 5000 }),
      ],
      true,
    );
    expect(bucketRateBp(q!)).toBe(2000);
    expect(bucketRateBp(bucketMonths([month('2026-01')], false)[0]!)).toBeNull();
  });
});

describe('importedRuns', () => {
  it('groups consecutive imported bars', () => {
    const b = bucketMonths(
      [imported('2019-01'), imported('2019-02'), month('2019-03'), imported('2019-04')],
      false,
    );
    expect(importedRuns(b)).toEqual([
      { from: '2019-01', to: '2019-02' },
      { from: '2019-04', to: '2019-04' },
    ]);
    expect(importedRuns(bucketMonths([month('2026-01')], false))).toEqual([]);
  });
});

describe('changes', () => {
  it('formats percentages and points', () => {
    expect(formatChangePct(170)).toBe('1.7 %');
    expect(formatChangePct(-800)).toBe('8 %');
    expect(formatChangePct(12_345)).toBe('123 %');
    expect(formatChangePts(310)).toBe('3.1 pts');
    expect(formatChangePts(-100)).toBe('1 pt');
  });

  it('reads good or bad by the figure, never by colour alone', () => {
    expect(changeView(170, 'up')).toEqual({ arrow: '▲', word: 'up', text: '1.7 %', tone: 'good' });
    expect(changeView(170, 'down')).toMatchObject({ arrow: '▲', tone: 'bad' });
    expect(changeView(-300, 'down')).toMatchObject({ arrow: '▼', word: 'down', tone: 'good' });
    expect(changeView(0, 'up')).toMatchObject({ arrow: null, word: 'no change', tone: 'neutral' });
    expect(changeView(-310, 'up', 'pts')).toMatchObject({ text: '3.1 pts', tone: 'bad' });
    expect(changeView(null, 'up')).toBeNull();
  });

  it('reads Recharts’ active label', () => {
    expect(activeKey({ activeLabel: '2019-02' })).toBe('2019-02');
    expect(activeKey({ activeLabel: undefined })).toBeNull();
    expect(activeKey(null)).toBeNull();
  });
});
