import type { MonthHeadline, MonthListItem } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { groupMonths, groupSummary, monthNetWorth, monthStatus } from './months';

// Synthetic figures only (R10).
const TODAY = '2026-12-22';

const headline = (cashAssetEq: number): MonthHeadline => ({
  totalCash: cashAssetEq,
  income: 0,
  countedExpense: 0,
  netInvested: 0,
  fxEffect: 0,
  unaccountedSpend: 0,
  assetValue: 0,
  marketGain: 0,
  cashAssetEq,
});

const item = (month: string, over: Partial<MonthListItem> = {}): MonthListItem => ({
  month,
  status: 'locked',
  lockedAt: '2026-01-01T00:00:00Z',
  kind: 'full',
  combinedInto: null,
  headline: headline(1_000_00),
  ...over,
});
const imported = (month: string, over: Partial<MonthListItem> = {}) =>
  item(month, { kind: 'snapshot_only', ...over });
const open = (month: string, over: Partial<MonthListItem> = {}) =>
  item(month, { status: 'open', lockedAt: null, headline: null, ...over });

describe('monthStatus', () => {
  it('ready: live, open and ended; open: imported unlocked or not ended; else none', () => {
    expect(monthStatus(open('2026-11'), TODAY)).toBe('ready');
    expect(monthStatus(open('2026-12'), TODAY)).toBe('open');
    expect(monthStatus(open('2020-05', { kind: 'snapshot_only' }), TODAY)).toBe('open');
    expect(monthStatus(item('2026-10'), TODAY)).toBeNull();
    expect(monthStatus(imported('2020-05'), TODAY)).toBeNull();
  });
});

describe('groupMonths', () => {
  it('recent live months, older years, and every imported month in one group', () => {
    const g = groupMonths(
      [
        open('2026-11'),
        item('2026-10', { headline: headline(1_300_00) }),
        item('2025-12', { headline: headline(1_200_00) }),
        item('2025-11', { headline: headline(1_100_00) }),
        item('2024-06'),
        imported('2024-05', { headline: headline(900_00) }),
        imported('2019-04', { headline: headline(500_00) }),
        imported('2019-03', { combinedInto: '2019-04', headline: null, status: 'open' }),
        imported('2019-02', { headline: headline(450_00) }),
      ],
      TODAY,
    );
    expect(g.recent.map((r) => r.item.month)).toEqual(['2026-11', '2026-10', '2025-12']);
    expect(g.recent[0]).toMatchObject({ status: 'ready', netWorth: null, change: null });
    // 2026-10 against 2026-09, which isn't in the list.
    expect(g.recent[1]).toMatchObject({ netWorth: 1_300_00, change: null });
    expect(g.recent[2]).toMatchObject({ netWorth: 1_200_00, change: 100_00 });
    expect(g.years).toEqual([
      { year: '2025', months: [expect.objectContaining({ change: null })] },
      { year: '2024', months: [expect.objectContaining({ change: 100_00 })] },
    ]);
    expect(g.years[0]!.months[0]!.item.month).toBe('2025-11');
    expect(g.imported).toMatchObject({ label: '2019–2024 · imported', open: 1 });
    expect(g.imported!.months.map((r) => r.item.month)).toEqual([
      '2024-05',
      '2019-04',
      '2019-03',
      '2019-02',
    ]);
    // April's change skips March, which is combined into it.
    expect(g.imported!.months[1]).toMatchObject({ netWorth: 500_00, change: 50_00 });
    expect(g.imported!.months[2]).toMatchObject({ netWorth: null, change: null, status: 'open' });
  });

  it('a single imported year; none at all', () => {
    expect(groupMonths([imported('2019-04'), imported('2019-05')], TODAY).imported?.label).toBe(
      '2019 · imported',
    );
    expect(groupMonths([item('2026-11')], TODAY).imported).toBeNull();
  });

  it('the net worth is the stored CashAsset Eq', () => {
    expect(monthNetWorth(item('2026-10', { headline: headline(42) }))).toBe(42);
    expect(monthNetWorth(open('2026-11'))).toBeNull();
  });
});

describe('groupSummary', () => {
  it('counts the months and the open ones', () => {
    const g = groupMonths(
      [imported('2019-04'), imported('2019-05', { status: 'open' }), imported('2019-06')],
      TODAY,
    );
    expect(groupSummary(g.imported!.months)).toBe('3 months · 1 open');
    expect(groupSummary(g.imported!.months.slice(0, 1))).toBe('1 month');
    expect(
      groupSummary(groupMonths([item('2024-06'), item('2024-05')], TODAY).years[0]!.months),
    ).toBe('2 months');
  });
});
