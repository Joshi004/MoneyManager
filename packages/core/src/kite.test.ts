import { describe, expect, it } from 'vitest';
import type { TradeInput } from './investments';
import {
  compareWithKite,
  indiaToday,
  kiteAgentReport,
  kiteConditionText,
  kiteCost,
  kitePriceDate,
  parseKiteHoldings,
  type KiteAppInstrument,
} from './kite';

// Phase 8.8: the Kite check (SPEC §6.6, v0.19–v0.20). Synthetic data only: paise, quantities × 1000.

let seq = 0;
const trade = (p: Partial<TradeInput> & Pick<TradeInput, 'kind'>): TradeInput => ({
  id: `t${String(++seq).padStart(3, '0')}`,
  date: '2025-01-01',
  adjustmentKind: null,
  quantity: 10_000,
  price: null,
  amount: 1_000_00,
  charges: null,
  ...p,
});

const stock = (
  n: number,
  symbol: string,
  trades: TradeInput[],
  over: Partial<KiteAppInstrument> = {},
): KiteAppInstrument => ({
  instrumentId: `i${n}`,
  type: 'equity',
  name: `${symbol} Ltd`,
  symbol,
  isin: `INE00000000${n}`,
  archived: false,
  folios: [{ folioId: `f${n}`, platform: 'Zerodha', trades }],
  ...over,
});

const k = (symbol: string, shares: number, cost: number, isin: string | null = null) => ({
  symbol,
  isin,
  exchange: 'NSE',
  quantity: shares * 1000,
  cost,
  lastPrice: null,
});

describe('kitePriceDate', () => {
  it("is India's date, moved back to Friday on a weekend", () => {
    expect(kitePriceDate(new Date('2026-12-18T18:29:00Z'))).toBe('2026-12-18'); // Fri 23:59 IST
    expect(kitePriceDate(new Date('2026-12-18T18:31:00Z'))).toBe('2026-12-18'); // Sat 00:01 IST
    expect(kitePriceDate(new Date('2026-12-20T12:00:00Z'))).toBe('2026-12-18'); // Sunday
    expect(kitePriceDate(new Date('2026-12-21T04:00:00Z'))).toBe('2026-12-21'); // Monday
    expect(indiaToday(new Date('2026-12-20T12:00:00Z'))).toBe('2026-12-20'); // corrections: Sunday
  });
});

describe('kiteCost', () => {
  it('multiplies the decimal text of the average, rounding half up to paise', () => {
    expect(kiteCost(2252, 9.648481, 'INR')).toBe(21_728_38); // 21728.379212
    expect(kiteCost(40, 47.238931, 'INR')).toBe(1_889_56); // 1889.55724
    expect(kiteCost(3, 0.005, 'INR')).toBe(2); // 0.015 → 0.02
    expect(kiteCost(0, 123.45, 'INR')).toBe(0);
  });
});

describe('parseKiteHoldings', () => {
  it('adds T1 shares, reads the last price and skips rows without a symbol', () => {
    expect(
      parseKiteHoldings([
        {
          tradingsymbol: 'alpha',
          isin: 'INE000000001',
          exchange: 'BSE',
          quantity: 10,
          t1_quantity: 2,
          average_price: 100.5,
          last_price: 123.456789,
        },
        { tradingsymbol: '', quantity: 5 },
        'junk',
        { tradingsymbol: 'BETA', quantity: 3, average_price: 0, last_price: 0 },
      ]),
    ).toEqual([
      {
        symbol: 'ALPHA',
        isin: 'INE000000001',
        exchange: 'BSE',
        quantity: 12_000,
        cost: 1_206_00,
        lastPrice: 1_234_568,
      },
      { symbol: 'BETA', isin: null, exchange: '', quantity: 3_000, cost: 0, lastPrice: null },
    ]);
  });
});

describe('compareWithKite', () => {
  it('sorts plain differences first and keeps matches within one paisa', () => {
    const rows = compareWithKite(
      [k('ALPHA', 10, 1_000_01), k('BETA', 12, 1_300_00), k('NEWCO', 4, 400_00, 'INE000000099')],
      [
        stock(1, 'ALPHA', [trade({ kind: 'buy' })]),
        stock(2, 'BETA', [trade({ kind: 'buy' })]),
        stock(3, 'GAMMA', [trade({ kind: 'buy' })]),
        stock(4, 'GONE', [trade({ kind: 'buy' })], { archived: true }),
      ],
    );
    expect(rows.map((r) => [r.symbol, r.status, r.condition, r.folioId])).toEqual([
      ['BETA', 'differs', null, 'f2'],
      ['GAMMA', 'agent', 'app_only', 'f3'],
      ['NEWCO', 'agent', 'kite_only', null],
      ['ALPHA', 'match', null, 'f1'],
    ]);
    expect(rows[0]).toMatchObject({
      isin: 'INE000000002', // Kite gave none: the app's
      exchange: 'NSE',
      kite: { quantity: 12_000, cost: 1_300_00 },
      app: { quantity: 10_000, cost: 1_000_00 },
    });
    expect(rows[2]).toMatchObject({ isin: 'INE000000099', exchange: 'NSE' });
  });

  it('matches by ISIN when the symbol differs, and counts Zerodha folios only', () => {
    const rows = compareWithKite(
      [k('ALPHA-BE', 10, 1_000_00, 'INE000000001')],
      [
        stock(1, 'ALPHA', [], {
          folios: [
            { folioId: 'z', platform: 'Zerodha', trades: [trade({ kind: 'buy' })] },
            { folioId: 'g', platform: 'Groww', trades: [trade({ kind: 'buy' })] },
          ],
        }),
      ],
    );
    expect(rows).toEqual([
      expect.objectContaining({ symbol: 'ALPHA', status: 'match', folioId: 'z' }),
    ]);
  });

  it('a quantity change with the cost unchanged is a split or bonus, for the agent', () => {
    const rows = compareWithKite(
      [k('SPLIT', 20, 1_000_50), k('BUY', 11, 1_100_00)],
      [stock(1, 'SPLIT', [trade({ kind: 'buy' })]), stock(2, 'BUY', [trade({ kind: 'buy' })])],
    );
    expect(rows.map((r) => [r.symbol, r.status, r.condition])).toEqual([
      ['BUY', 'differs', null],
      ['SPLIT', 'agent', 'quantity_only'],
    ]);
    expect(kiteConditionText(rows[1]!)).toBe(
      'Quantity 10 → 20 (×2) with the cost unchanged. Likely a split or a bonus.',
    );
  });

  it('explains a demerged cost, and sends a demerged quantity, a sell or a folio problem to the agent', () => {
    const demerger = trade({
      kind: 'adjustment',
      adjustmentKind: 'demerger',
      date: '2025-06-01',
      quantity: 0,
      amount: -100_00,
    });
    const rows = compareWithKite(
      [
        k('PARENT', 10, 1_000_00),
        k('CHANGED', 12, 1_000_00),
        k('SOLD', 5, 600_00),
        k('TWO', 20, 2_000_00),
        k('ELSEWHERE', 10, 1_000_00),
      ],
      [
        stock(1, 'PARENT', [trade({ kind: 'buy' }), demerger]),
        stock(2, 'CHANGED', [trade({ kind: 'buy' }), { ...demerger, id: 'd2' }]),
        stock(3, 'SOLD', [
          trade({ kind: 'buy' }),
          trade({ kind: 'sell', date: '2025-06-01', quantity: 5_000, amount: 700_00 }),
        ]),
        stock(4, 'TWO', [], {
          folios: [
            { folioId: 'a', platform: 'Zerodha', trades: [trade({ kind: 'buy' })] },
            { folioId: 'b', platform: 'zerodha (old)', trades: [trade({ kind: 'buy' })] },
          ],
        }),
        stock(5, 'ELSEWHERE', [], {
          folios: [{ folioId: 'g', platform: 'Groww', trades: [trade({ kind: 'buy' })] }],
        }),
      ],
    );
    expect(rows.map((r) => [r.symbol, r.status, r.condition])).toEqual([
      ['CHANGED', 'agent', 'demerger_quantity'],
      ['ELSEWHERE', 'agent', 'platform'],
      ['SOLD', 'agent', 'sell'],
      ['PARENT', 'explained', null],
      ['TWO', 'match', null],
    ]);
    expect(kiteConditionText(rows[3]!)).toMatch(/keeps the company's published cost split/);
  });
});

describe('kiteAgentReport', () => {
  it('lists what needs an agent, with identifiers, both sides and the condition', () => {
    const rows = compareWithKite(
      [k('NEWCO', 40, 1_889_56, 'INE000000099'), k('ALPHA', 10, 1_000_00)],
      [stock(1, 'ALPHA', [trade({ kind: 'buy' })]), stock(2, 'GAMMA', [trade({ kind: 'buy' })])],
    );
    expect(kiteAgentReport('2026-12-19', rows)).toBe(
      [
        'Kite check of 2026-12-19: 2 items need an agent session (/kite-fix).',
        '',
        '1. GAMMA (GAMMA Ltd) [INE000000002 · instrument i2]',
        '   Kite: none',
        '   App: 10 shares, cost ₹1000.00 (avg ₹100.00)',
        '   In the app, not in Kite: gone from the Zerodha account. Sold outside the app, merged, delisted or transferred out.',
        '',
        '2. NEWCO [NSE · INE000000099]',
        '   Kite: 40 shares, cost ₹1889.56 (avg ₹47.239)',
        '   App: none',
        '   In Kite, not in the app: new in the Zerodha account. Likely a demerger, an IPO allotment or a transfer in.',
      ].join('\n'),
    );
  });
});
