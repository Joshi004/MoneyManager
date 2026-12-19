import { describe, expect, it } from 'vitest';
import { adjustmentCategoryId, valueUpdate } from './account-value';
import { UNACCOUNTED_ID, VALUE_CHANGE_ID } from './categories';
import { UpdateValueSchema } from './schemas';

// Phase 8.7a: Update value (SPEC §6.1, v0.21).
describe('valueUpdate', () => {
  it('records money missing from a Total Cash account as Unaccounted spending', () => {
    expect(valueUpdate('bank', 50_000_00, 48_000_00)).toEqual({
      type: 'expense',
      amount: 2_000_00,
      categoryId: UNACCOUNTED_ID,
    });
    // A card owes more than the app knows: −10,000 → −12,500.
    expect(valueUpdate('credit_card', -10_000_00, -12_500_00)).toEqual({
      type: 'expense',
      amount: 2_500_00,
      categoryId: UNACCOUNTED_ID,
    });
    expect(valueUpdate('cash', 100_00, 350_00)).toMatchObject({ type: 'income', amount: 250_00 });
  });

  it("records an `other` account's new value as a value change", () => {
    expect(valueUpdate('other', 5_00_000_00, 5_12_000_00)).toEqual({
      type: 'income',
      amount: 12_000_00,
      categoryId: VALUE_CHANGE_ID,
    });
    expect(valueUpdate('other', 5_00_000_00, 4_90_000_00)).toMatchObject({
      type: 'expense',
      categoryId: VALUE_CHANGE_ID,
    });
    expect(adjustmentCategoryId('lent')).toBe(UNACCOUNTED_ID);
  });

  it('refuses a balance the account already has', () => {
    expect(() => valueUpdate('bank', 100_00, 100_00)).toThrow('already has this balance');
  });

  it('needs a reason', () => {
    expect(
      UpdateValueSchema.safeParse({ date: '2026-12-19', balance: 1, note: '  ' }).success,
    ).toBe(false);
    expect(
      UpdateValueSchema.parse({ date: '2026-12-19', balance: -5, note: ' PF statement ' }),
    ).toEqual({ date: '2026-12-19', balance: -5, note: 'PF statement' });
  });
});
