import { netWorthBridge, type BridgeFigures, type MonthListItem } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  CLASS_LINK,
  asOfText,
  changeText,
  dayMonth,
  keepSignWithAmount,
  monthEndLabel,
  monthRange,
  monthRows,
  niceTicks,
  monthTransactionsLink,
  oldestRateDate,
  openedInMonth,
  parseMonth,
  bridgeTableParts,
  partCell,
  parsePart,
  parseRange,
  shareText,
  shortMonth,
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

  it('Starting balances corrected has a row, and a table column, only when there is one', () => {
    const corrected = netWorthBridge({ ...figures, startCorrected: 5_000_00 });
    const row = waterfallRows(corrected)!.rows.find((r) => r.key === 'start');
    expect(row).toMatchObject({ label: 'Starting balances corrected', value: 5_000_00 });
    const labels = (bridge: typeof corrected | null) =>
      bridgeTableParts([{ bridge: null }, { bridge }]).map((p) => p.label);
    expect(labels(corrected).slice(-3)).toEqual(['Unaccounted', 'Starting balances', 'Other']);
    expect(labels(netWorthBridge(figures))).not.toContain('Starting balances');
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

  it('keeps a sign with its amount', () => {
    expect(keepSignWithAmount('other changes +₹12.2L, currency −₹8K.')).toBe(
      'other changes +\u2060₹12.2L, currency −\u2060₹8K.',
    );
  });

  it('signs amounts with a real minus', () => {
    const f = (m: number) => `₹${m / 100}`;
    expect(signedAmount(62_000_00, f)).toBe('+₹62000');
    expect(signedAmount(-8_000_00, f)).toBe('−₹8000');
    expect(signedAmount(0, f)).toBe('₹0');
    const whole = (m: number) => `₹${Math.round(m / 100)}`;
    expect(signedAmount(-40, whole)).toBe('₹0');
    expect(signedAmount(40, whole)).toBe('₹0');
    expect(signedAmount(-60, whole)).toBe('−₹1');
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

describe('month by month', () => {
  const headline = (
    cashAssetEq: number,
    over: Partial<NonNullable<MonthListItem['headline']>> = {},
  ) => ({
    totalCash: cashAssetEq,
    income: 50_000_00,
    countedExpense: 20_000_00,
    netInvested: 0,
    fxEffect: 0,
    unaccountedSpend: 0,
    assetValue: 0,
    marketGain: 0,
    cashAssetEq,
    ...over,
  });
  const item = (month: string, over: Partial<MonthListItem> = {}): MonthListItem => ({
    month,
    status: 'locked',
    lockedAt: null,
    kind: 'full',
    combinedInto: null,
    headline: null,
    ...over,
  });
  const items: MonthListItem[] = [
    item('2026-11', { status: 'open' }),
    item('2026-10', { headline: headline(10_30_000_00) }),
    item('2026-09', { headline: headline(10_00_000_00) }),
    item('2019-05', { kind: 'snapshot_only', headline: headline(5_40_000_00) }),
    item('2019-04', { kind: 'snapshot_only', combinedInto: '2019-05' }),
    item('2019-03', { kind: 'snapshot_only', headline: headline(5_00_000_00) }),
  ];
  const live = netWorthBridge({ ...figures, opening: null, closing: 10_50_000_00 });

  it('lists the range newest first: so far, not closed, stored; gaps and combined months left out', () => {
    const rows = monthRows(items, {
      current: '2026-12',
      from: '2026-08',
      live,
      today: 10_50_000_00,
    });
    expect(rows.map((r) => [r.month, r.status, r.closing, r.change])).toEqual([
      ['2026-12', 'current', 10_50_000_00, null],
      ['2026-11', 'notClosed', null, null],
      ['2026-10', 'stored', 10_30_000_00, 30_000_00],
      ['2026-09', 'stored', 10_00_000_00, null],
    ]);
    expect(rows[2]!.bridge).toMatchObject({ saved: 30_000_00, residual: 0 });
    const all = monthRows(items, { current: '2026-12', from: '2019-03', live: null, today: null });
    expect(all.slice(-2).map((r) => [r.month, r.change, r.bridge?.fxEffect])).toEqual([
      ['2019-05', 40_000_00, null],
      ['2019-03', null, null],
    ]);
  });

  it('measures the current month from its live opening', () => {
    const withOpening = netWorthBridge({
      ...figures,
      opening: 10_30_000_00,
      closing: 10_50_000_00,
    });
    const [row] = monthRows(items, {
      current: '2026-12',
      from: '2026-12',
      live: withOpening,
      today: 10_50_000_00,
    });
    expect(row).toMatchObject({ status: 'current', change: 20_000_00 });
  });

  it("writes a part's cell: signed, n/a, or a dash", () => {
    const f = (m: number) => `₹${m / 100}`;
    const imported = netWorthBridge({ ...figures, fxEffect: null, imported: true });
    expect(partCell(imported, 'saved', f)).toBe('+₹62000');
    expect(partCell(imported, 'currency', f)).toBe('n/a');
    expect(partCell(live, 'other', f)).toBe('—');
    expect(partCell(null, 'saved', f)).toBe('—');
  });

  it('picks round axis ticks around the values', () => {
    expect(niceTicks([6_57_550_00, 4_95_550_00, 5_22_600_00, 7_07_080_00])).toEqual([
      4_00_000_00, 5_00_000_00, 6_00_000_00, 7_00_000_00, 8_00_000_00,
    ]);
    expect(niceTicks([10_00_000_00])).toEqual([
      9_00_000_00, 9_50_000_00, 10_00_000_00, 10_50_000_00, 11_00_000_00,
    ]);
    expect(niceTicks([])).toEqual([]);
  });

  it('reads ?month= and names months', () => {
    expect(parseMonth('2026-10', items, '2026-12')).toBe('2026-10');
    expect(parseMonth('2026-12', items, '2026-12')).toBe('2026-12');
    expect(parseMonth('2027-01', items, '2026-12')).toBeNull();
    expect(parseMonth('2026-08', items, '2026-12')).toBeNull();
    expect(parseMonth('2019-04', items, '2026-12')).toBeNull();
    expect(parseMonth('2026-13', items, '2026-12')).toBeNull();
    expect(parseMonth(null, items, '2026-12')).toBeNull();
    expect(shortMonth('2026-11')).toBe('Nov 2026');
  });
});
