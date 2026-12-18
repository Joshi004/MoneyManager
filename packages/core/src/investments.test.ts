import { describe, expect, it } from 'vitest';
import {
  averagePrice,
  buildPortfolio,
  combinePositions,
  demergerAdjustments,
  positionFromTrades,
  quantityValue,
  shareBp,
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
      charges: 0,
      complete: true,
    });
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

  it('flags a held instrument without a price and leaves it out of value and P&L', () => {
    const noPrice = buildPortfolio(
      instruments.map((i) => (i.instrumentId === 'eq-b' ? { ...i, price: null } : i)),
      'INR',
    );
    expect(noPrice.missingPrices).toEqual(['eq-b']);
    expect(noPrice.totals.equity).toMatchObject({
      invested: 3_000_00,
      currentValue: 1_500_00,
      unrealizedPnl: 500_00,
      complete: false,
    });
    expect(
      noPrice.holdings.find((h) => h.instrumentId === 'eq-b')!.shares.currentOfTypeBp,
    ).toBeNull();
  });

  it('handles an empty portfolio', () => {
    const empty = buildPortfolio([], 'INR');
    expect(empty.totals.all).toMatchObject({ invested: 0, currentValue: 0, growthBp: null });
    expect(empty.byType).toEqual([]);
  });
});
