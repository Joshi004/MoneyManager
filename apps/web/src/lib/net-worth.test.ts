import { netWorthBridge, type BridgeFigures } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  CLASS_LINK,
  asOfText,
  changeText,
  dayMonth,
  monthEndLabel,
  monthRange,
  monthTransactionsLink,
  oldestRateDate,
  openedInMonth,
  parsePart,
  parseRange,
  shareText,
  signedAmount,
  wholePercents,
  scalePercent,
  waterfallRows,
} from './net-worth';

// Synthetic figures, minor units.
const figures: BridgeFigures = {
  month: '2026-12',
  opening: 1_21_60_000_00,
  closing: 1_23_45_000_00,
  income: 1_00_000_00,
  spending: 38_000_00,
  unaccountedSpend: 0,
  fxEffect: -8_000_00,
  marketGain: 1_31_000_00,
  soFar: true,
};

describe('waterfallRows', () => {
  it('floats each part from the running total, on a scale holding 0 and the change', () => {
    const w = waterfallRows(netWorthBridge(figures))!;
    expect(w.change).toBe(1_85_000_00);
    expect(w.rows.map((r) => [r.key, r.start, r.end, r.kind])).toEqual([
      ['saved', 0, 62_000_00, 'up'],
      ['market', 62_000_00, 1_93_000_00, 'up'],
      ['currency', 1_93_000_00, 1_85_000_00, 'down'],
      ['unaccounted', 1_85_000_00, 1_85_000_00, 'zero'],
    ]);
    // 0 … 1,93,000 with 8 % padding on each side.
    expect(w.scale).toEqual({ min: -15_440_00, max: 2_08_440_00 });
    expect(scalePercent(w.scale.min, w.scale)).toBe(0);
    expect(scalePercent(w.scale.max, w.scale)).toBe(100);
  });

  it('shows Other changes only when it is not zero, and not-available parts as such', () => {
    const w = waterfallRows(
      netWorthBridge({ ...figures, closing: figures.closing! + 10_000_00, fxEffect: null }),
    )!;
    expect(w.rows.map((r) => [r.key, r.value, r.kind])).toEqual([
      ['saved', 62_000_00, 'up'],
      ['market', 1_31_000_00, 'up'],
      ['currency', null, 'na'],
      ['unaccounted', 0, 'zero'],
      // +₹1,95,000 − ₹62,000 − ₹1,31,000 (Currency not available counts as nothing).
      ['other', 2_000_00, 'up'],
    ]);
    expect(w.rows.at(-1)!.label).toBe('Other changes');
  });

  it('has a scale for a fall and for no change, and nothing without an opening', () => {
    const down = waterfallRows(
      netWorthBridge({ ...figures, closing: 1_21_18_000_00, marketGain: -96_000_00 }),
    )!;
    expect(down.change).toBe(-42_000_00);
    expect(down.scale.min).toBeLessThan(-42_000_00);
    expect(down.scale.max).toBeGreaterThan(62_000_00);
    const flat = waterfallRows(
      netWorthBridge({
        ...figures,
        closing: figures.opening,
        income: 0,
        spending: 0,
        fxEffect: 0,
        marketGain: 0,
      }),
    )!;
    expect(flat.scale).toEqual({ min: -1, max: 1 });
    expect(waterfallRows(netWorthBridge({ ...figures, opening: null }))).toBeNull();
  });
});

describe('texts', () => {
  it('labels dates and month-ends, with the year only when it is not this year', () => {
    expect(dayMonth('2026-12-20', '2026-12-22')).toBe('20 Dec');
    expect(dayMonth('2025-10-31', '2026-12-22')).toBe('31 Oct 2025');
    expect(monthEndLabel('2026-11', '2026-12-22')).toBe('30 Nov');
    expect(monthEndLabel('2024-02', '2026-12-22')).toBe('29 Feb 2024');
  });

  it('reads the change with its arrow and share of the opening', () => {
    expect(changeText(1_85_000_00, 1_21_60_000_00)).toEqual({
      direction: 'up',
      arrow: '▲',
      amount: 1_85_000_00,
      percent: '1.5 %',
    });
    expect(changeText(-42_000_00, 1_00_000_00)).toMatchObject({
      direction: 'down',
      arrow: '▼',
      amount: 42_000_00,
      percent: '42.0 %',
    });
    expect(changeText(0, 0)).toMatchObject({ direction: 'none', arrow: '', percent: null });
  });

  it('says how current the prices and rates are', () => {
    const today = '2026-12-22';
    expect(asOfText('2026-12-20', '2026-12-18', today)).toBe('prices and rates as of 18 Dec');
    expect(asOfText('2026-12-20', null, today)).toBe('prices as of 20 Dec');
    expect(asOfText(null, '2026-12-21', today)).toBe('rates as of 21 Dec');
    expect(asOfText(null, null, today)).toBeNull();
    const acc = (currency: string, rateDate: string | null, over = {}) => ({
      status: 'active',
      hideBalance: false,
      currency,
      rateDate,
      ...over,
    });
    expect(
      oldestRateDate(
        [
          acc('INR', null),
          acc('AED', '2026-12-19'),
          acc('USD', '2026-12-15', { status: 'closed' }),
          acc('EUR', '2026-12-21'),
        ],
        'INR',
      ),
    ).toBe('2026-12-19');
  });

  it('parses the history range, defaulting to All', () => {
    expect(parseRange('3y')).toBe('3y');
    expect(parseRange('all')).toBe('all');
    expect(parseRange('10y')).toBe('all');
    expect(parseRange(null)).toBe('all');
  });

  it('links each class to its place', () => {
    expect(CLASS_LINK.stocks).toBe('/investments?type=equity');
    expect(CLASS_LINK.debt).toBe('/accounts?group=credit_card');
  });
});

describe('sheets and links', () => {
  it('reads ?part=', () => {
    expect(parsePart('saved')).toBe('saved');
    expect(parsePart('other')).toBe('other');
    expect(parsePart('everything')).toBeNull();
    expect(parsePart(null)).toBeNull();
  });

  it('rounds shares to whole percents that add up to 100', () => {
    expect(wholePercents([3_449, 3_149, 2_449, 153, 800])).toEqual([35, 31, 24, 2, 8]);
    expect(wholePercents([9_960, 40])).toEqual([100, 0]);
    expect(wholePercents([])).toEqual([]);
    expect(shareText(0, 40)).toBe('<1 %');
    expect(shareText(34, 3_400)).toBe('34 %');
  });

  it('signs amounts with a real minus', () => {
    const f = (m: number) => `₹${m / 100}`;
    expect(signedAmount(62_000_00, f)).toBe('+₹62000');
    expect(signedAmount(-8_000_00, f)).toBe('−₹8000');
    expect(signedAmount(0, f)).toBe('₹0');
  });

  it("links to a month's transactions, or the range of a combined month", () => {
    const items = [
      { month: '2019-03', combinedInto: null },
      { month: '2019-02', combinedInto: '2019-03' },
      { month: '2019-01', combinedInto: null },
    ];
    expect(monthTransactionsLink(items, '2019-01')).toBe('/transactions?month=2019-01');
    expect(monthTransactionsLink(items, '2019-03')).toBe(
      '/transactions?from=2019-02-01&to=2019-03-31',
    );
    expect(monthRange(items, '2019-01')).toEqual({ from: '2019-01-01', to: '2019-01-31' });
  });

  it('lists the accounts opened in a month with an opening balance', () => {
    const a = (id: string, openingDate: string, openingBalance: number, hideBalance = false) => ({
      id,
      openingDate,
      openingBalance,
      hideBalance,
    });
    const list = [
      a('new', '2026-12-04', 40_000_00),
      a('zero', '2026-12-05', 0),
      a('old', '2026-11-30', 10_000_00),
      a('hidden', '2026-12-01', 5_00, true),
    ];
    expect(openedInMonth(list, '2026-12').map((x) => x.id)).toEqual(['new']);
  });
});
