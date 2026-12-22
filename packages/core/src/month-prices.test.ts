import { describe, expect, it } from 'vitest';
import {
  MonthPricesSchema,
  monthEndFallback,
  monthHoldingValue,
  priceAtMonthEnd,
  referenceMonthEnd,
  valueMonthHoldings,
  type MonthHolding,
} from './month-prices';

// Phase 8.7c. Synthetic holdings: quantities × 1000, prices × 10⁴, values in paise.
const h = (over: Partial<MonthHolding> & Pick<MonthHolding, 'name'>): MonthHolding => {
  const base = {
    instrumentId: over.name,
    type: 'equity' as const,
    quantity: 0,
    pendingCost: 0,
    price: null,
    priceDate: null,
    source: null,
    ...over,
  };
  return { ...base, value: monthHoldingValue(base, 'INR') };
};

describe('month-end holdings', () => {
  it('values units at the price and pending buys at cost', () => {
    expect(monthHoldingValue({ quantity: 10_000, pendingCost: 0, price: 1_234_500 }, 'INR')).toBe(
      1_234_50,
    );
    expect(monthHoldingValue({ quantity: 0, pendingCost: 5_000_00, price: null }, 'INR')).toBe(
      5_000_00,
    );
    expect(monthHoldingValue({ quantity: 1_500, pendingCost: 0, price: null }, 'INR')).toBeNull();
  });

  it('adds what has a price and lists what has none', () => {
    expect(
      valueMonthHoldings([
        h({ name: 'Alpha', quantity: 10_000, price: 2_000_000 }),
        h({
          name: 'Beta Fund',
          type: 'mf',
          quantity: 100_500,
          price: 200_000,
          pendingCost: 1_000_00,
        }),
        h({ name: 'Gamma', quantity: 5_000 }),
      ]),
    ).toEqual({ value: 2_000_00 + 2_010_00 + 1_000_00, missingPrices: ['Gamma'] });
  });

  it("validates the owner's prices", () => {
    const id = '01900000-0000-7000-8000-000000000001';
    expect(MonthPricesSchema.safeParse({ prices: [{ instrumentId: id, price: 0 }] }).success).toBe(
      false,
    );
    expect(
      MonthPricesSchema.parse({ prices: [{ instrumentId: id, price: 1 }] }).prices,
    ).toHaveLength(1);
  });
});

describe('the reference month-end of since month-end (v0.42)', () => {
  it('takes the last ended month with stored prices, else the one before, else none', () => {
    const stored = (months: string[]) => (m: string) => months.includes(m);
    expect(referenceMonthEnd('2026-12-22', stored(['2026-11', '2026-10']))).toEqual({
      month: '2026-11',
      date: '2026-11-30',
    });
    expect(referenceMonthEnd('2026-12-01', stored(['2026-10']))).toEqual({
      month: '2026-10',
      date: '2026-10-31',
    });
    expect(referenceMonthEnd('2027-01-02', stored(['2026-11']))).toEqual({
      month: '2026-11',
      date: '2026-11-30',
    });
    expect(referenceMonthEnd('2026-12-22', stored(['2026-09']))).toBeNull();
    expect(referenceMonthEnd('2026-03-05', stored(['2026-02']))).toEqual({
      month: '2026-02',
      date: '2026-02-28',
    });
  });

  it('prices an instrument at the month-end: stored, else a current price not newer', () => {
    const current = { price: 1_500_000, date: '2026-11-28' };
    expect(priceAtMonthEnd(1_200_000, current, '2026-11-30')).toBe(1_200_000);
    expect(priceAtMonthEnd(null, current, '2026-11-30')).toBe(1_500_000);
    expect(priceAtMonthEnd(undefined, current, '2026-11-27')).toBeNull();
    expect(priceAtMonthEnd(null, null, '2026-11-30')).toBeNull();
  });

  it('dates an owner-entered fallback price at the month-end', () => {
    expect(monthEndFallback({ month: '2026-11', price: 5, priceDate: null })).toEqual({
      price: 5,
      date: '2026-11-30',
      month: '2026-11',
    });
    expect(monthEndFallback({ month: '2026-11', price: 5, priceDate: '2026-11-27' }).date).toBe(
      '2026-11-27',
    );
  });
});
