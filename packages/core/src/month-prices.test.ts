import { describe, expect, it } from 'vitest';
import {
  MonthPricesSchema,
  monthHoldingValue,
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
