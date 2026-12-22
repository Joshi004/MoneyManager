import { describe, expect, it } from 'vitest';
import {
  holdingChip,
  holdingDetail,
  nextSort,
  parseInvestmentsParams,
  pnlTone,
  priceFlag,
  shownPriceDate,
  signedPercent,
  sortHoldings,
  sortParams,
  sparklinePoints,
  weightOf,
} from './portfolio';

// Synthetic rows: only the fields the helpers read.
type Row = Parameters<typeof sortHoldings>[0][number];
const row = (
  name: string,
  value: number | null,
  extra: Partial<Omit<Row, 'valuation'>> & { pnl?: number | null; growthBp?: number | null } = {},
): Row => ({
  name,
  valuation: {
    invested: (value ?? 0) / 2,
    currentValue: value,
    unrealizedPnl: extra.pnl ?? null,
    growthBp: extra.growthBp ?? null,
    averagePrice: null,
  },
  sinceMonthEnd: extra.sinceMonthEnd ?? null,
  priceDate: extra.priceDate ?? null,
  fallbackDate: extra.fallbackDate ?? null,
  priceBasis: extra.priceBasis ?? 'current',
});

const names = (rows: Row[]) => rows.map((r) => r.name);

describe('parseInvestmentsParams', () => {
  it('reads the segment, sort and direction, with fallbacks', () => {
    expect(parseInvestmentsParams(new URLSearchParams(''))).toEqual({
      type: 'all',
      sort: 'value',
      dir: 'desc',
    });
    expect(parseInvestmentsParams(new URLSearchParams('type=mf&sort=pnl_pct&dir=asc'))).toEqual({
      type: 'mf',
      sort: 'pnl_pct',
      dir: 'asc',
    });
    // Net worth's class links (U11) use the same values.
    expect(parseInvestmentsParams(new URLSearchParams('type=equity')).type).toBe('equity');
    expect(parseInvestmentsParams(new URLSearchParams('type=gold&sort=x&dir=up'))).toEqual({
      type: 'all',
      sort: 'value',
      dir: 'desc',
    });
    // Names and price dates go A–Z / oldest first unless told otherwise.
    expect(parseInvestmentsParams(new URLSearchParams('sort=name')).dir).toBe('asc');
    expect(parseInvestmentsParams(new URLSearchParams('sort=price_date')).dir).toBe('asc');
  });

  it('keeps defaults out of the URL', () => {
    expect(sortParams('value', 'desc')).toEqual({ sort: null, dir: null });
    expect(sortParams('value', 'asc')).toEqual({ sort: null, dir: 'asc' });
    expect(sortParams('pnl', 'desc')).toEqual({ sort: 'pnl', dir: null });
    expect(sortParams('name', 'desc')).toEqual({ sort: 'name', dir: 'desc' });
  });

  it('flips the current column, starts another in its natural direction', () => {
    expect(nextSort({ sort: 'value', dir: 'desc' }, 'value')).toEqual({
      sort: 'value',
      dir: 'asc',
    });
    expect(nextSort({ sort: 'value', dir: 'asc' }, 'pnl')).toEqual({ sort: 'pnl', dir: 'desc' });
    expect(nextSort({ sort: 'value', dir: 'desc' }, 'name')).toEqual({ sort: 'name', dir: 'asc' });
  });
});

describe('sortHoldings', () => {
  const rows = [
    row('Beta', 300, { pnl: -20, growthBp: -500 }),
    row('Alpha', 100, { pnl: 40, growthBp: 8000 }),
    row('Gamma', 300, { pnl: null, growthBp: null }),
    row('Delta', 50, { pnl: 40, growthBp: 1000 }),
  ];

  it('sorts by value, ties by name', () => {
    expect(names(sortHoldings(rows, 'value', 'desc'))).toEqual(['Beta', 'Gamma', 'Alpha', 'Delta']);
    expect(names(sortHoldings(rows, 'value', 'asc'))).toEqual(['Delta', 'Alpha', 'Beta', 'Gamma']);
  });

  it('puts unknown figures last both ways', () => {
    expect(names(sortHoldings(rows, 'pnl', 'desc'))).toEqual(['Alpha', 'Delta', 'Beta', 'Gamma']);
    expect(names(sortHoldings(rows, 'pnl', 'asc'))).toEqual(['Beta', 'Alpha', 'Delta', 'Gamma']);
    expect(names(sortHoldings(rows, 'pnl_pct', 'desc'))).toEqual([
      'Alpha',
      'Delta',
      'Beta',
      'Gamma',
    ]);
  });

  it('sorts by name and by the shown price date', () => {
    expect(names(sortHoldings(rows, 'name', 'asc'))).toEqual(['Alpha', 'Beta', 'Delta', 'Gamma']);
    const dated = [
      row('A', 1, { priceDate: '2026-12-20' }),
      row('B', 1, { priceDate: '2026-12-01' }),
      row('C', 1, { priceBasis: 'month_end', fallbackDate: '2026-11-30' }),
      row('D', 1, { priceBasis: 'cost' }),
    ];
    expect(names(sortHoldings(dated, 'price_date', 'asc'))).toEqual(['C', 'B', 'A', 'D']);
    expect(names(sortHoldings(dated, 'price_date', 'desc'))).toEqual(['A', 'B', 'C', 'D']);
  });

  it('sorts by since month-end', () => {
    const since = [
      row('A', 1, { sinceMonthEnd: -5 }),
      row('B', 1, { sinceMonthEnd: 10 }),
      row('C', 1, { sinceMonthEnd: null }),
    ];
    expect(names(sortHoldings(since, 'since', 'desc'))).toEqual(['B', 'A', 'C']);
  });

  it('reads the shown price date by basis', () => {
    expect(
      shownPriceDate({ priceBasis: 'current', priceDate: '2026-12-20', fallbackDate: null }),
    ).toBe('2026-12-20');
    expect(
      shownPriceDate({ priceBasis: 'month_end', priceDate: null, fallbackDate: '2026-11-30' }),
    ).toBe('2026-11-30');
    expect(shownPriceDate({ priceBasis: 'cost', priceDate: null, fallbackDate: null })).toBeNull();
  });
});

describe('a row’s parts', () => {
  it('gives gains and losses a glyph, a colour and a word', () => {
    expect(pnlTone(4400)).toEqual({ glyph: '▲', className: 'text-income-strong', label: 'gain' });
    expect(pnlTone(-1)).toEqual({ glyph: '▼', className: 'text-destructive', label: 'loss' });
    expect(pnlTone(0)).toEqual({ glyph: '', className: '', label: '' });
    expect(pnlTone(null).glyph).toBe('');
    expect(signedPercent(3760)).toBe('+37.6 %');
    expect(signedPercent(-140)).toBe('-1.4 %');
  });

  it('flags an estimate before a stale price', () => {
    const stale = new Map([['a', '2026-12-10']]);
    expect(
      priceFlag({ instrumentId: 'a', priceBasis: 'current', fallbackDate: null }, stale),
    ).toEqual({ kind: 'stale', date: '2026-12-10' });
    expect(priceFlag({ instrumentId: 'b', priceBasis: 'current', fallbackDate: null }, stale)).toBe(
      null,
    );
    expect(
      priceFlag({ instrumentId: 'a', priceBasis: 'month_end', fallbackDate: '2026-11-30' }, stale),
    ).toEqual({ kind: 'month_end', date: '2026-11-30' });
    expect(priceFlag({ instrumentId: 'c', priceBasis: 'cost', fallbackDate: null }, stale)).toEqual(
      {
        kind: 'cost',
      },
    );
  });

  it('chips a fund by category and a stock by symbol; details name the platforms', () => {
    const folio = (platform: string, quantity: number) =>
      ({ platform, position: { quantity, pendingBuys: 0 } }) as never;
    expect(holdingChip({ type: 'mf', sector: 'Flexi Cap', symbol: null })).toBe('Flexi Cap');
    expect(holdingChip({ type: 'equity', sector: 'FMCG', symbol: 'GAMMA' })).toBe('GAMMA');
    expect(
      holdingDetail({
        type: 'equity',
        symbol: 'GAMMA',
        sector: 'FMCG',
        folios: [folio('Broker', 20_000), folio('Old', 0)],
      }),
    ).toBe('GAMMA · FMCG · Broker');
    expect(
      holdingDetail({ type: 'mf', symbol: null, sector: null, folios: [folio('Coin', 0)] }),
    ).toBe('Coin');
  });

  it('weighs a row against the portfolio on All, its type on a segment', () => {
    const shares = {
      currentOfTypeBp: 4000,
      investedOfTypeBp: 3000,
      currentOfPortfolioBp: 2000,
      investedOfPortfolioBp: 1500,
    };
    expect(weightOf({ shares }, 'all')).toEqual({ current: 2000, invested: 1500 });
    expect(weightOf({ shares }, 'mf')).toEqual({ current: 4000, invested: 3000 });
  });
});

describe('the holding page', () => {
  it('draws a sparkline from the first value at the left to the last at the right', () => {
    expect(sparklinePoints([], 100, 40)).toBe('');
    expect(sparklinePoints([5], 100, 40)).toBe('');
    // Lowest at the bottom (y = height − pad), highest at the top (y = pad).
    expect(sparklinePoints([10, 30, 20], 100, 40, 2)).toBe('2,38 50,2 98,20');
    // A flat line sits in the middle.
    expect(sparklinePoints([7, 7], 60, 30, 0)).toBe('0,15 60,15');
  });
});
