import { describe, expect, it } from 'vitest';
import {
  averagePrice,
  buildPortfolio,
  combinePositions,
  demergerAdjustments,
  netInvestedAfter,
  positionAt,
  positionFromTrades,
  quantityValue,
  realizedBetween,
  shareBp,
  sinceMonthEnd,
  sortTrades,
  valuePosition,
  type InstrumentInput,
  type TradeInput,
} from './investments';

// Synthetic figures only (R10). Expected values were worked out independently with exact
// decimal arithmetic. Scales: quantity × 1000, price × 10⁴, amounts in paise.

let seq = 0;
const t = (over: Partial<TradeInput> & Pick<TradeInput, 'kind' | 'date'>): TradeInput => ({
  id: `t${String(++seq).padStart(4, '0')}`,
  adjustmentKind: null,
  quantity: null,
  price: null,
  amount: 0,
  charges: null,
  ...over,
});
const buy = (date: string, units: number, price: string, amount: number, charges?: number) =>
  t({
    kind: 'buy',
    date,
    quantity: units * 1000,
    price: Math.round(Number(price) * 10_000),
    amount,
    charges: charges ?? null,
  });
const sell = (date: string, units: number, amount: number) =>
  t({ kind: 'sell', date, quantity: units * 1000, amount });

describe('scaled arithmetic', () => {
  it('values units at a price, rounding half away from zero', () => {
    expect(quantityValue(1_234_567, 456_789, 'INR')).toBe(56_393_66);
    expect(quantityValue(1000, 5, 'INR')).toBe(0); // ₹0.0005 → 0 paise
    expect(quantityValue(1000, 50, 'INR')).toBe(1); // ₹0.005 → 1 paisa
  });

  it('gives the average price of what is held, or null when nothing is', () => {
    expect(averagePrice(4_615_00, 40_000, 'INR')).toBe(1_153_750);
    expect(averagePrice(50_000_00, 1_234_567, 'INR')).toBe(405_000);
    expect(averagePrice(100, 0, 'INR')).toBeNull();
  });

  it('computes shares without dividing by zero', () => {
    expect(shareBp(1, 3)).toBe(3333);
    expect(shareBp(2, 3)).toBe(6667);
    expect(shareBp(-1, 8)).toBe(-1250);
    expect(shareBp(5, 0)).toBeNull();
    expect(shareBp(5, -10)).toBeNull();
  });
});

describe('positionFromTrades (average-cost method)', () => {
  it('weights the average by units bought', () => {
    const p = positionFromTrades([
      buy('2024-01-10', 10, '100.00', 1_000_00),
      buy('2024-03-05', 30, '120.50', 3_615_00),
    ]);
    expect(p).toMatchObject({ quantity: 40_000, cost: 4_615_00, realizedPnl: 0, issues: [] });
    expect(valuePosition(p, null, 'INR').averagePrice).toBe(1_153_750);
  });

  it('removes cost in proportion to units sold and books the difference as realized', () => {
    const p = positionFromTrades([
      buy('2024-01-10', 10, '100.00', 1_000_00),
      buy('2024-03-05', 30, '120.50', 3_615_00),
      sell('2024-06-01', 15, 1_950_00),
    ]);
    expect(p).toMatchObject({ quantity: 25_000, cost: 2_884_37, realizedPnl: 219_37 });
    const v = valuePosition(p, 1_250_000, 'INR');
    // The removed cost is rounded to the paisa, so the average moves by a hundredth of a paisa.
    expect(v).toEqual({
      invested: 2_884_37,
      currentValue: 3_125_00,
      unrealizedPnl: 240_63,
      growthBp: 834,
      averagePrice: 1_153_748,
    });
  });

  it('leaves no cost, average or value once everything is sold', () => {
    const p = positionFromTrades([
      buy('2024-01-10', 3, '100.00', 300_00),
      buy('2024-01-11', 4, '110.00', 440_00),
      sell('2024-02-01', 7, 900_00),
    ]);
    expect(p).toMatchObject({ quantity: 0, cost: 0, realizedPnl: 160_00 });
    expect(valuePosition(p, null, 'INR')).toEqual({
      invested: 0,
      currentValue: 0,
      unrealizedPnl: 0,
      growthBp: null,
      averagePrice: null,
    });
  });

  it('applies a split or bonus as more units at the same cost', () => {
    const split = positionFromTrades([
      buy('2022-01-04', 14, '1100.00', 15_400_00),
      t({ kind: 'adjustment', adjustmentKind: 'split', date: '2022-07-28', quantity: 126_000 }),
      buy('2022-07-28', 10, '95.00', 950_00), // same day: after the split
    ]);
    expect(split).toMatchObject({ quantity: 150_000, cost: 16_350_00 });
    expect(valuePosition(split, null, 'INR').averagePrice).toBe(1_090_000);

    const bonus = positionFromTrades([
      buy('2023-01-02', 5, '2000.00', 10_000_00),
      t({ kind: 'adjustment', adjustmentKind: 'bonus', date: '2023-10-28', quantity: 5_000 }),
    ]);
    expect(bonus).toMatchObject({ quantity: 10_000, cost: 10_000_00 });
    expect(valuePosition(bonus, null, 'INR').averagePrice).toBe(10_000_000);
  });

  it('counts MF buys with pending units at cost, outside the average', () => {
    const p = positionFromTrades([
      t({ kind: 'opening', date: '2025-01-01', quantity: 1_234_567, amount: 50_000_00 }),
      t({ kind: 'buy', date: '2026-12-05', quantity: null, amount: 5_000_00 }),
    ]);
    expect(p).toMatchObject({
      quantity: 1_234_567,
      cost: 50_000_00,
      pendingCost: 5_000_00,
      pendingBuys: 1,
    });
    expect(valuePosition(p, 456_789, 'INR')).toEqual({
      invested: 55_000_00,
      currentValue: 61_393_66,
      unrealizedPnl: 6_393_66,
      growthBp: 1162,
      averagePrice: 405_000,
    });
    // Only pending buys: nothing priced, the value is the cost.
    const onlyPending = positionFromTrades([
      t({ kind: 'buy', date: '2026-12-05', quantity: null, amount: 2_000_00 }),
    ]);
    expect(valuePosition(onlyPending, null, 'INR')).toMatchObject({
      invested: 2_000_00,
      currentValue: 2_000_00,
      unrealizedPnl: 0,
      averagePrice: null,
    });
  });

  it('has no current value when units are held without a price', () => {
    const v = valuePosition(
      positionFromTrades([buy('2024-01-10', 1, '10.00', 10_00)]),
      null,
      'INR',
    );
    expect(v).toMatchObject({
      invested: 10_00,
      currentValue: null,
      unrealizedPnl: null,
      growthBp: null,
    });
  });

  it('keeps charges apart from cost and P&L', () => {
    const p = positionFromTrades([
      buy('2024-01-10', 10, '100.00', 1_000_00, 12_34),
      t({ kind: 'sell', date: '2024-02-01', quantity: 10_000, amount: 1_100_00, charges: 15_00 }),
    ]);
    expect(p).toMatchObject({ cost: 0, realizedPnl: 100_00, charges: 27_34 });
  });

  it('reports bad data and clamps at zero instead of failing', () => {
    const oversold = positionFromTrades([
      buy('2024-01-10', 2, '100.00', 200_00),
      t({ id: 'bad-sell', kind: 'sell', date: '2024-01-20', quantity: 3_000, amount: 330_00 }),
    ]);
    expect(oversold).toMatchObject({ quantity: 0, cost: 0, realizedPnl: 130_00 });
    expect(oversold.issues).toEqual([{ code: 'oversold', tradeId: 'bad-sell' }]);

    const negative = positionFromTrades([
      buy('2024-01-10', 2, '100.00', 200_00),
      t({
        id: 'bad-adj',
        kind: 'adjustment',
        adjustmentKind: 'correction',
        date: '2024-01-20',
        quantity: -5_000,
        amount: -300_00,
      }),
    ]);
    expect(negative).toMatchObject({ quantity: 0, cost: 0 });
    expect(negative.issues.map((i) => i.code)).toEqual(['negative_quantity', 'negative_cost']);
  });

  it('orders a day as opening, adjustment, buy, sell, then by id', () => {
    const day = '2024-05-05';
    const sorted = sortTrades([
      t({ id: 'b', kind: 'sell', date: day }),
      t({ id: 'z', kind: 'buy', date: day }),
      t({ id: 'a', kind: 'buy', date: day }),
      t({ id: 'c', kind: 'adjustment', date: day }),
      t({ id: 'd', kind: 'opening', date: day }),
      t({ id: 'e', kind: 'sell', date: '2024-05-04' }),
    ]);
    expect(sorted.map((x) => x.id)).toEqual(['e', 'd', 'c', 'a', 'z', 'b']);
  });

  it('combines folios of one instrument', () => {
    const a = positionFromTrades([
      t({ kind: 'opening', date: '2024-01-01', quantity: 4_321_000, amount: 2_000_00_00 }),
    ]);
    const b = positionFromTrades([
      t({ kind: 'opening', date: '2025-01-01', quantity: 1_000_500, amount: 1_100_00_00 }),
      t({ kind: 'buy', date: '2026-12-01', quantity: null, amount: 10_000_00 }),
    ]);
    expect(combinePositions([a, b])).toMatchObject({
      quantity: 5_321_500,
      cost: 3_100_00_00,
      pendingCost: 10_000_00,
      pendingBuys: 1,
    });
  });
});

describe('demergerAdjustments', () => {
  const parent = [
    buy('2021-06-01', 100, '300.00', 30_000_00),
    buy('2021-10-14', 57, '250.25', 14_264_25),
    buy('2025-01-06', 10, '400.00', 4_000_00), // on the record date: not entitled
    buy('2026-03-04', 50, '410.00', 20_500_00), // after
  ];

  it('moves the cost share of the units held before the record date', () => {
    const { parent: p, child: c } = demergerAdjustments(parent, '2025-01-06', 1351, 17_000);
    expect(p).toEqual({
      date: '2025-01-06',
      kind: 'adjustment',
      adjustmentKind: 'demerger',
      quantity: 0,
      amount: -5_980_10,
    });
    expect(c).toEqual({ ...p, quantity: 17_000, amount: 5_980_10 });

    // Applied: the parent keeps every unit at the reduced cost; the new instrument has the rest.
    const after = positionFromTrades([...parent, { ...p, id: 'adj', price: null, charges: null }]);
    expect(after).toMatchObject({ quantity: 217_000, cost: 68_764_25 - 5_980_10 });
    const child = positionFromTrades([{ ...c, id: 'adj2', price: null, charges: null }]);
    expect(child).toMatchObject({ quantity: 17_000, cost: 5_980_10 });
    expect(valuePosition(child, null, 'INR').averagePrice).toBe(3_517_706);
  });

  it('rejects impossible terms', () => {
    expect(() => demergerAdjustments(parent, '2021-01-01', 1351, 17_000)).toThrow(/Nothing/);
    expect(() => demergerAdjustments(parent, '2025-01-06', 0, 17_000)).toThrow(/cost share/);
    expect(() => demergerAdjustments(parent, '2025-01-06', 10_000, 17_000)).toThrow(/cost share/);
    expect(() => demergerAdjustments(parent, '2025-01-06', 1351, 0)).toThrow(/quantity/);
  });
});

describe('buildPortfolio', () => {
  const instruments: InstrumentInput[] = [
    {
      instrumentId: 'eq-a',
      type: 'equity',
      name: 'Alpha',
      sector: 'Bank',
      currency: 'INR',
      price: 1_500_000, // ₹150
      folios: [
        {
          folioId: 'f1',
          platform: 'Zerodha',
          status: 'active',
          trades: [buy('2024-01-01', 10, '100.00', 1_000_00)],
        },
      ],
    },
    {
      instrumentId: 'eq-b',
      type: 'equity',
      name: 'Beta',
      sector: 'Hotel',
      currency: 'INR',
      price: 500_000, // ₹50
      folios: [
        {
          folioId: 'f2',
          platform: 'Zerodha',
          status: 'active',
          trades: [buy('2024-01-01', 20, '100.00', 2_000_00)],
        },
      ],
    },
    {
      instrumentId: 'mf-a',
      type: 'mf',
      name: 'Gamma Fund',
      sector: 'Small Cap',
      currency: 'INR',
      price: 300_000, // ₹30
      folios: [
        {
          folioId: 'f3',
          platform: 'Earlier app',
          status: 'inactive',
          trades: [t({ kind: 'opening', date: '2023-01-01', quantity: 100_000, amount: 2_000_00 })],
        },
        {
          folioId: 'f4',
          platform: 'Groww',
          status: 'active',
          trades: [t({ kind: 'opening', date: '2025-01-01', quantity: 50_000, amount: 1_250_00 })],
        },
      ],
    },
    {
      instrumentId: 'mf-sold',
      type: 'mf',
      name: 'Delta Fund',
      sector: 'Large Cap',
      currency: 'INR',
      price: null,
      folios: [
        {
          folioId: 'f5',
          platform: 'Groww',
          status: 'inactive',
          trades: [
            t({ kind: 'opening', date: '2023-01-01', quantity: 10_000, amount: 100_00 }),
            t({ kind: 'sell', date: '2024-01-01', quantity: 10_000, amount: 150_00 }),
          ],
        },
      ],
    },
    {
      instrumentId: 'usd-x',
      type: 'equity',
      name: 'Foreign',
      sector: null,
      currency: 'USD',
      price: 10_000,
      folios: [],
    },
  ];

  const p = buildPortfolio(instruments, 'INR');

  it('totals equity, MF and the whole portfolio', () => {
    // Equity: invested 3000, value 1500 + 1000 = 2500. MF: invested 3250 + 0, value 4500.
    expect(p.totals.equity).toEqual({
      invested: 3_000_00,
      currentValue: 2_500_00,
      unrealizedPnl: -500_00,
      growthBp: -1667,
      realizedPnl: 0,
      realizedFy: null,
      realizedYtd: null,
      charges: 0,
      complete: true,
      estimated: 0,
      sinceMonthEnd: null,
      sinceMonthEndComplete: false,
    });
    expect(p.monthEnd).toBeNull();
    expect(p.periods).toBeNull();
    expect(p.holdings.every((h) => h.priceBasis === 'current' && h.sinceMonthEnd === null)).toBe(
      true,
    );
    expect(p.totals.mf).toMatchObject({
      invested: 3_250_00,
      currentValue: 4_500_00,
      unrealizedPnl: 1_250_00,
      growthBp: 3846,
      realizedPnl: 50_00,
      complete: true, // the sold fund holds nothing, so its missing price doesn't matter
    });
    expect(p.totals.all).toMatchObject({
      invested: 6_250_00,
      currentValue: 7_000_00,
      unrealizedPnl: 750_00,
      growthBp: 1200,
      realizedPnl: 50_00,
    });
    expect(p.otherCurrency).toEqual(['usd-x']);
    expect(p.missingPrices).toEqual([]);
  });

  it('combines folios and marks a holding active if any folio is', () => {
    const fund = p.holdings.find((h) => h.instrumentId === 'mf-a')!;
    expect(fund.active).toBe(true);
    expect(fund.folios.map((f) => [f.platform, f.status, f.valuation.currentValue])).toEqual([
      ['Earlier app', 'inactive', 3_000_00],
      ['Groww', 'active', 1_500_00],
    ]);
    expect(fund.valuation).toMatchObject({ invested: 3_250_00, currentValue: 4_500_00 });
    expect(fund.valuation.averagePrice).toBe(216_667);
    expect(p.holdings.find((h) => h.instrumentId === 'mf-sold')!.active).toBe(false);
  });

  it('gives shares of the asset type and of the whole portfolio', () => {
    const shares = Object.fromEntries(p.holdings.map((h) => [h.instrumentId, h.shares]));
    expect(shares['eq-a']).toEqual({
      currentOfTypeBp: 6000,
      investedOfTypeBp: 3333,
      currentOfPortfolioBp: 2143,
      investedOfPortfolioBp: 1600,
    });
    expect(shares['mf-a']).toEqual({
      currentOfTypeBp: 10_000,
      investedOfTypeBp: 10_000,
      currentOfPortfolioBp: 6429,
      investedOfPortfolioBp: 5200,
    });
    // A holding sold to zero has a zero share, not a division error.
    expect(shares['mf-sold']).toEqual({
      currentOfTypeBp: 0,
      investedOfTypeBp: 0,
      currentOfPortfolioBp: 0,
      investedOfPortfolioBp: 0,
    });
  });

  it('allocates by asset type and sector, largest first, leaving out empty slices', () => {
    expect(p.byType.map((s) => [s.key, s.currentValue, s.currentShareBp])).toEqual([
      ['mf', 4_500_00, 6429],
      ['equity', 2_500_00, 3571],
    ]);
    expect(p.bySector.map((s) => s.key)).toEqual(['Small Cap', 'Bank', 'Hotel']);
  });

  it('values a held instrument without a price at its month-end price, else at cost (v0.42)', () => {
    const noPrice = buildPortfolio(
      instruments.map((i) => (i.instrumentId === 'eq-b' ? { ...i, price: null } : i)),
      'INR',
    );
    expect(noPrice.missingPrices).toEqual(['eq-b']);
    // Beta: 20 shares, cost ₹2,000, counted at cost (P&L 0).
    expect(noPrice.totals.equity).toMatchObject({
      invested: 3_000_00,
      currentValue: 3_500_00,
      unrealizedPnl: 500_00,
      complete: false,
      estimated: 1,
    });
    expect(noPrice.totals.all).toMatchObject({ complete: false, estimated: 1 });
    expect(noPrice.totals.mf).toMatchObject({ complete: true, estimated: 0 });
    const beta = noPrice.holdings.find((h) => h.instrumentId === 'eq-b')!;
    expect(beta).toMatchObject({ price: null, priceBasis: 'cost', fallbackDate: null });
    expect(beta.valuation).toMatchObject({ currentValue: 2_000_00, unrealizedPnl: 0, growthBp: 0 });
    expect(beta.folios[0]!.valuation.currentValue).toBe(2_000_00);
    expect(beta.shares.currentOfTypeBp).toBe(5714); // 2000 / 3500

    const monthEnd = buildPortfolio(
      instruments.map((i) =>
        i.instrumentId === 'eq-b'
          ? {
              ...i,
              price: null,
              fallback: { price: 800_000, date: '2026-11-28', month: '2026-11' },
            }
          : i,
      ),
      'INR',
    );
    const atMonthEnd = monthEnd.holdings.find((h) => h.instrumentId === 'eq-b')!;
    expect(atMonthEnd).toMatchObject({ priceBasis: 'month_end', fallbackDate: '2026-11-28' });
    expect(atMonthEnd.valuation).toMatchObject({ currentValue: 1_600_00, unrealizedPnl: -400_00 });
    expect(monthEnd.totals.equity).toMatchObject({
      currentValue: 3_100_00,
      complete: false,
      estimated: 1,
    });
    // A fallback is ignored while there is a current price, and for a holding sold to zero.
    const ignored = buildPortfolio(
      instruments.map((i) => ({
        ...i,
        fallback: { price: 1, date: '2026-11-30', month: '2026-11' },
      })),
      'INR',
    );
    expect(ignored.holdings.every((h) => h.priceBasis === 'current')).toBe(true);
    expect(ignored.totals.all).toMatchObject({ currentValue: 7_000_00, estimated: 0 });
  });

  it('allocates stocks by sector and funds by fund category, as shares of their type', () => {
    const unclassified = buildPortfolio(
      instruments.map((i) => (i.instrumentId === 'eq-b' ? { ...i, sector: null } : i)),
      'INR',
    );
    expect(
      unclassified.byEquitySector.map((s) => [s.key, s.currentValue, s.currentShareBp]),
    ).toEqual([
      ['Bank', 1_500_00, 6000],
      ['Unclassified', 1_000_00, 4000],
    ]);
    expect(unclassified.byEquitySector[0]!.investedShareBp).toBe(3333);
    // The sold fund is worth nothing and left out; Small Cap is all of the funds.
    expect(p.byFundCategory.map((s) => [s.key, s.currentShareBp, s.investedShareBp])).toEqual([
      ['Small Cap', 10_000, 10_000],
    ]);
  });

  it('handles an empty portfolio', () => {
    const empty = buildPortfolio([], 'INR');
    expect(empty.totals.all).toMatchObject({ invested: 0, currentValue: 0, growthBp: null });
    expect(empty.byType).toEqual([]);
  });
});

describe('realized P&L in a period, positions at a date, net invested since (v0.42)', () => {
  // FY 2026–27 starts 1 Apr 2026. Two folios of one stock.
  const folioA = [
    buy('2026-01-10', 10, '100.00', 1_000_00),
    sell('2026-03-31', 4, 600_00), // cost 400: +200 in FY 2025–26
    sell('2026-04-01', 2, 100_00), // cost 200: −100 in FY 2026–27
  ];
  const folioB = [
    buy('2026-02-01', 5, '200.00', 1_000_00),
    sell('2026-12-01', 5, 1_500_00), // cost 1000: +500
    sell('2026-12-02', 1, 50_00), // oversold: nothing held, proceeds count as today (clamped)
  ];

  it('counts the sells dated in the period, both ends included', () => {
    expect(realizedBetween(folioA, '2025-04-01', '2026-03-31')).toBe(200_00);
    expect(realizedBetween(folioA, '2026-04-01', '2027-03-31')).toBe(-100_00);
    expect(realizedBetween(folioA, '2026-01-01', '2026-12-22')).toBe(100_00);
    expect(realizedBetween(folioB, '2026-04-01', '2027-03-31')).toBe(550_00);
    expect(positionFromTrades(folioB).realizedPnl).toBe(550_00);
  });

  it('gives the position at the end of a date', () => {
    expect(positionAt(folioA, '2026-03-31')).toMatchObject({ quantity: 6_000, cost: 600_00 });
    expect(positionAt(folioA, '2026-01-09')).toMatchObject({ quantity: 0, cost: 0 });
    expect(positionAt(folioA, '2026-04-01')).toMatchObject({ quantity: 4_000, cost: 400_00 });
  });

  it('adds up the money put in after a date: buys, openings, corrections; sells out', () => {
    const trades = [
      t({ kind: 'opening', date: '2026-10-01', quantity: 10_000, amount: 1_000_00 }),
      buy('2026-12-05', 2, '120.00', 240_00, 20_00), // charges aside: cost 240
      sell('2026-12-06', 1, 130_00),
      t({ kind: 'adjustment', adjustmentKind: 'split', date: '2026-12-07', quantity: 11_000 }),
      t({
        kind: 'adjustment',
        adjustmentKind: 'correction',
        date: '2026-12-08',
        quantity: 1_000,
        amount: 55_00,
      }),
      t({ kind: 'buy', date: '2026-12-09', amount: 500_00 }), // pending units
    ];
    expect(netInvestedAfter(trades, '2026-11-30')).toBe(240_00 - 130_00 + 0 + 55_00 + 500_00);
    expect(netInvestedAfter(trades, '2026-09-30')).toBe(1_000_00 + 665_00);
    expect(netInvestedAfter(trades, '2026-12-31')).toBe(0);
  });

  it('nets a demerger to zero over the two instruments', () => {
    const parent = [buy('2026-01-05', 100, '400.00', 40_000_00)];
    const { parent: out, child: into } = demergerAdjustments(parent, '2026-12-06', 1351, 100_000);
    const parentAfter = [...parent, t({ ...out, id: 'dm-p' })];
    const childAfter = [t({ ...into, id: 'dm-c' })];
    expect(netInvestedAfter(parentAfter, '2026-11-30')).toBe(-5_404_00);
    expect(
      netInvestedAfter(parentAfter, '2026-11-30') + netInvestedAfter(childAfter, '2026-11-30'),
    ).toBe(0);
  });
});

describe('sinceMonthEnd (v0.42)', () => {
  const base = { monthEndDate: '2026-11-30', currency: 'INR' };
  const held = [buy('2026-10-01', 10, '100.00', 1_000_00)];

  it('is the value change, a buy at the current price leaving it unchanged', () => {
    // 10 shares: ₹120 at month-end, ₹150 now → +₹300.
    const before = sinceMonthEnd({
      ...base,
      folios: [held],
      monthEndPrice: 1_200_000,
      currentValue: quantityValue(10_000, 1_500_000, 'INR'),
    });
    expect(before).toBe(300_00);
    // Buy 5 more at ₹150 after the month-end: value +750, net invested +750.
    const after = sinceMonthEnd({
      ...base,
      folios: [[...held, buy('2026-12-10', 5, '150.00', 750_00)]],
      monthEndPrice: 1_200_000,
      currentValue: quantityValue(15_000, 1_500_000, 'INR'),
    });
    expect(after).toBe(before);
  });

  it('equals the unrealized P&L of a holding bought after the month-end', () => {
    const trades = [buy('2026-12-03', 4, '250.00', 1_000_00)];
    const currentValue = quantityValue(4_000, 2_800_000, 'INR');
    expect(sinceMonthEnd({ ...base, folios: [trades], monthEndPrice: null, currentValue })).toBe(
      currentValue - 1_000_00,
    );
  });

  it('counts a holding sold out since the month-end: proceeds − month-end value', () => {
    const trades = [...held, sell('2026-12-04', 10, 1_350_00)];
    expect(
      sinceMonthEnd({ ...base, folios: [trades], monthEndPrice: 1_200_000, currentValue: 0 }),
    ).toBe(150_00);
  });

  it('values a pending fund buy before the month-end at cost', () => {
    const trades = [t({ kind: 'buy', date: '2026-11-20', amount: 500_00 })];
    expect(
      sinceMonthEnd({ ...base, folios: [trades], monthEndPrice: null, currentValue: 500_00 }),
    ).toBe(0);
  });

  it('adds up several folios, and is unknown without a month-end price for units held', () => {
    const other = [buy('2026-11-01', 5, '110.00', 550_00)];
    expect(
      sinceMonthEnd({
        ...base,
        folios: [held, other],
        monthEndPrice: 1_200_000,
        currentValue: quantityValue(15_000, 1_300_000, 'INR'),
      }),
    ).toBe(150_00);
    expect(
      sinceMonthEnd({ ...base, folios: [held], monthEndPrice: null, currentValue: 1_500_00 }),
    ).toBeNull();
    expect(
      sinceMonthEnd({ ...base, folios: [held], monthEndPrice: 1_200_000, currentValue: null }),
    ).toBeNull();
  });
});

describe('buildPortfolio with a month-end and periods (v0.42)', () => {
  const periods = {
    fy: { from: '2026-04-01', to: '2027-03-31', label: 'FY 2026–27' },
    ytd: { from: '2026-01-01', to: '2026-12-22', label: '2026' },
  };
  const monthEnd = { month: '2026-11', date: '2026-11-30' };
  const stock = (id: string, over: Partial<InstrumentInput>): InstrumentInput => ({
    instrumentId: id,
    type: 'equity',
    name: id,
    sector: 'Bank',
    currency: 'INR',
    price: 1_500_000,
    folios: [],
    ...over,
  });
  const folio = (trades: TradeInput[]) => ({
    folioId: `f-${trades[0]!.id}`,
    platform: 'Broker',
    status: 'active' as const,
    trades,
  });
  const instruments: InstrumentInput[] = [
    // +₹300 since month-end; a sell in March (FY 2025–26, this calendar year): +₹100.
    stock('a', {
      monthEndPrice: 1_200_000,
      folios: [folio([buy('2026-01-05', 11, '100.00', 1_100_00), sell('2026-03-10', 1, 200_00)])],
    }),
    // Bought after the month-end at ₹125, now ₹150: +₹250. A sell in December 2025 (+₹50) is in
    // neither period. A sell in April (FY): +₹40.
    stock('b', {
      monthEndPrice: null,
      folios: [
        folio([
          buy('2025-11-01', 1, '100.00', 100_00),
          sell('2025-12-01', 1, 150_00),
          buy('2026-04-01', 1, '100.00', 100_00),
          sell('2026-04-02', 1, 140_00),
          buy('2026-12-02', 10, '125.00', 1_250_00),
        ]),
      ],
    }),
    // Held at the month-end without a month-end price: unknown, so the total is partial.
    stock('c', { monthEndPrice: null, folios: [folio([buy('2026-06-01', 1, '100.00', 100_00)])] }),
    // No current price: at cost, no since figure.
    stock('d', { price: null, folios: [folio([buy('2026-06-01', 2, '100.00', 200_00)])] }),
    {
      instrumentId: 'f',
      type: 'mf',
      name: 'Fund',
      sector: null,
      currency: 'INR',
      price: 200_000,
      monthEndPrice: 180_000,
      folios: [
        folio([t({ kind: 'opening', date: '2025-01-01', quantity: 100_000, amount: 1_500_00 })]),
      ],
    },
  ];
  const p = buildPortfolio(instruments, 'INR', { monthEnd, periods });
  const h = (id: string) => p.holdings.find((x) => x.instrumentId === id)!;

  it('gives each holding its change since the month-end and its realized P&L per period', () => {
    expect(p.monthEnd).toEqual(monthEnd);
    expect(p.periods).toEqual(periods);
    expect(h('a')).toMatchObject({ sinceMonthEnd: 300_00, realizedFy: 0, realizedYtd: 100_00 });
    expect(h('b')).toMatchObject({ sinceMonthEnd: 250_00, realizedFy: 40_00, realizedYtd: 40_00 });
    expect(h('b').position.realizedPnl).toBe(90_00);
    expect(h('c').sinceMonthEnd).toBeNull();
    expect(h('d')).toMatchObject({ priceBasis: 'cost', sinceMonthEnd: null });
    expect(h('f').sinceMonthEnd).toBe(200_00); // 100 units: ₹18 → ₹20
  });

  it('adds them up per type, marking a partial total', () => {
    expect(p.totals.equity).toMatchObject({
      sinceMonthEnd: 550_00,
      sinceMonthEndComplete: false,
      realizedFy: 40_00,
      realizedYtd: 140_00,
      realizedPnl: 190_00,
      estimated: 1,
      complete: false,
    });
    expect(p.totals.mf).toMatchObject({
      sinceMonthEnd: 200_00,
      sinceMonthEndComplete: true,
      realizedFy: 0,
      estimated: 0,
    });
    expect(p.totals.all).toMatchObject({
      sinceMonthEnd: 750_00,
      sinceMonthEndComplete: false,
      realizedFy: 40_00,
      realizedYtd: 140_00,
    });
  });

  it('has no total when no holding has a known figure', () => {
    const unknown = buildPortfolio([instruments[2]!], 'INR', { monthEnd, periods });
    expect(unknown.totals.all).toMatchObject({ sinceMonthEnd: null, sinceMonthEndComplete: false });
    const empty = buildPortfolio([], 'INR', { monthEnd, periods });
    expect(empty.totals.all).toMatchObject({ sinceMonthEnd: 0, sinceMonthEndComplete: true });
  });
});
