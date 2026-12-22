import type { ReportMonth } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  bucketMonths,
  parsePeriod,
  percent,
  stackRows,
  stackSeries,
  sumFigure,
  transactionsLink,
} from './report-view';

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

describe('parsePeriod', () => {
  const p = (q: string) => parsePeriod(new URLSearchParams(q), '2026-12');
  it('defaults to the last 12 months; this year; all time; custom (ordered, validated)', () => {
    expect(p('')).toEqual({ preset: '12m', from: '2026-01', to: '2026-12' });
    expect(p('period=year')).toEqual({ preset: 'year', from: '2026-01', to: '2026-12' });
    expect(p('period=all')).toEqual({ preset: 'all', from: undefined, to: '2026-12' });
    expect(p('period=custom&from=2020-06&to=2021-01')).toMatchObject({
      from: '2020-06',
      to: '2021-01',
    });
    expect(p('period=custom&from=2021-01&to=2020-06')).toMatchObject({
      from: '2020-06',
      to: '2021-01',
    });
    expect(p('period=custom&from=bad')).toMatchObject({ from: '2026-01', to: '2026-12' });
    expect(p('period=nonsense').preset).toBe('12m');
  });
});

describe('bucketMonths', () => {
  it('monthly buckets with a combined month folded into its target range', () => {
    const b = bucketMonths(
      [
        month('2019-02', { combinedInto: '2019-03' }),
        month('2019-03', { combinedFrom: ['2019-02'] }),
      ],
      false,
    );
    expect(b.map((x) => [x.label, x.months.length, x.from, x.to])).toEqual([
      ['Feb 2019', 0, '2019-02-01', '2019-02-28'],
      ['Mar 2019', 1, '2019-02-01', '2019-03-31'],
    ]);
  });

  it('quarterly buckets sum the figures; null when no month has one', () => {
    const b = bucketMonths(
      [month('2019-01'), month('2019-02'), month('2019-03', { savings: 10 }), month('2019-04')],
      true,
    );
    expect(b.map((x) => x.label)).toEqual(['Q1 2019', 'Q2 2019']);
    expect(b[0]!.from).toBe('2019-01-01');
    expect(b[0]!.to).toBe('2019-03-31');
    expect(sumFigure(b[0]!, 'income')).toBe(300);
    expect(sumFigure(b[0]!, 'savings')).toBe(10);
    expect(sumFigure(b[1]!, 'savings')).toBeNull();
  });
});

describe('stackSeries and stackRows', () => {
  const cats = Array.from({ length: 10 }, (_, i) => ({
    id: `c${i}`,
    name: `Cat ${i}`,
    sortOrder: i,
  }));
  it('top 8 by amount, coloured in category order (not rank), the rest as Other', () => {
    const categories = cats.map((c, i) => ({
      categoryId: c.id,
      name: c.name,
      amount: (i + 1) * 100,
    }));
    categories.sort((a, b) => b.amount - a.amount);
    const series = stackSeries({ categories }, cats);
    expect(series.map((s) => s.key)).toEqual([
      'c2',
      'c3',
      'c4',
      'c5',
      'c6',
      'c7',
      'c8',
      'c9',
      'other',
    ]);
    expect(series[0]!.color).toBe('var(--chart-1)');
    expect(series.at(-1)!.color).toBe('var(--chart-other)');
    const rows = stackRows(
      bucketMonths(
        [
          month('2019-01', {
            spendingByCategory: [
              { categoryId: 'c0', amount: 5 },
              { categoryId: 'c1', amount: 7 },
              { categoryId: 'c9', amount: 3 },
            ],
          }),
        ],
        false,
      ),
      series,
    );
    expect(rows[0]).toMatchObject({ c9: 3, other: 12, c2: 0 });
  });

  it('no Other when everything fits; colours stay with the category', () => {
    const a = stackSeries({ categories: [{ categoryId: 'c5', name: 'Cat 5', amount: 9 }] }, cats);
    const b = stackSeries(
      {
        categories: [
          { categoryId: 'c1', name: 'Cat 1', amount: 99 },
          { categoryId: 'c5', name: 'Cat 5', amount: 9 },
        ],
      },
      cats,
    );
    expect(a).toEqual([{ key: 'c5', name: 'Cat 5', color: 'var(--chart-1)' }]);
    expect(b.map((s) => s.key)).toEqual(['c1', 'c5']);
  });
});

describe('links and percent', () => {
  it('drill-down links carry the range, the filters and the kind', () => {
    const range = { from: '2019-02-01', to: '2019-03-31' };
    expect(transactionsLink(range, { accountId: 'a' })).toBe(
      '/transactions?from=2019-02-01&to=2019-03-31&kind=spending&accountId=a',
    );
    expect(
      transactionsLink(range, { categoryId: 'f' }, { categoryId: 'r', merchant: 'Cafe X' }),
    ).toBe(
      '/transactions?from=2019-02-01&to=2019-03-31&kind=spending&categoryId=r&merchant=Cafe+X',
    );
    expect(transactionsLink(range, {}, { kind: 'income', label: 'l' })).toContain('kind=income');
    expect(percent(3675)).toBe('36.8 %');
    expect(percent(null)).toBe('–');
  });
});
