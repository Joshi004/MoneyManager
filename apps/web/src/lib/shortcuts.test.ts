import { describe, expect, it } from 'vitest';
import { cardPrefill, owingBalances, pickCashAccount, repayPrefill } from './shortcuts';

const a = (id: string, type: string, balance = 0, currency = 'INR', status = 'active') =>
  ({ id, name: id, type, balance, currency, status }) as Parameters<typeof cardPrefill>[0][number];

const accounts = [
  a('hdfc', 'bank', 184_550_00),
  a('axis', 'bank', 10_00),
  a('card', 'credit_card', -5_450_00),
  a('card2', 'credit_card', -100),
  a('mashreq', 'bank', 0, 'AED'),
  a('ravi', 'lent', 1_000_00),
];

describe('cardPrefill', () => {
  it('pays the card that owes the most, from the last-used bank, for the amount owed', () => {
    expect(cardPrefill(accounts, 'axis')).toEqual({
      ok: true,
      prefill: { accountId: 'axis', counterAccountId: 'card', amount: 5_450_00 },
    });
  });
  it('ignores a last-used account in another currency', () => {
    const r = cardPrefill(accounts, 'mashreq');
    expect(r.ok && r.prefill.accountId).toBe('hdfc');
  });
  it('leaves the amount empty when nothing is owed', () => {
    const r = cardPrefill([a('hdfc', 'bank'), a('card', 'credit_card', 0)], null);
    expect(r).toEqual({ ok: true, prefill: { accountId: 'hdfc', counterAccountId: 'card' } });
  });
  it('explains what is missing', () => {
    expect(cardPrefill([a('hdfc', 'bank')], null)).toEqual({
      ok: false,
      message: 'Add a credit card account first.',
    });
    const closed = [a('card', 'credit_card'), a('hdfc', 'bank', 0, 'INR', 'closed')];
    expect(cardPrefill(closed, null).ok).toBe(false);
  });
});

describe('pickCashAccount (Lend)', () => {
  it('is the last account used, in any currency, never a card or an Owed balance', () => {
    expect(pickCashAccount(accounts, 'mashreq')?.id).toBe('mashreq');
    expect(pickCashAccount(accounts, 'card')?.id).toBe('hdfc');
    expect(pickCashAccount(accounts, 'ravi')?.id).toBe('hdfc');
    expect(pickCashAccount([a('ravi', 'lent')], null)).toBeUndefined();
  });
});

describe('Get repaid', () => {
  it('offers the open balances that owe something, the largest first', () => {
    const owed = [
      { ...a('small', 'lent', 5_00, 'AED'), baseBalance: 115_00 },
      { ...a('settled', 'lent', 0), baseBalance: 0 },
      { ...a('owing', 'lent', -5_00), baseBalance: -5_00 },
      { ...a('large', 'lent', 900_00), baseBalance: 900_00 },
      { ...a('gone', 'lent', 900_00, 'INR', 'closed'), baseBalance: 900_00 },
    ];
    expect(owingBalances(owed).map((o) => o.id)).toEqual(['large', 'small']);
  });
  it('brings the whole balance back to the last account used in its currency', () => {
    expect(repayPrefill(a('ravi', 'lent', 1_000_00), accounts, 'axis')).toEqual({
      ok: true,
      prefill: { accountId: 'ravi', counterAccountId: 'axis', amount: 1_000_00 },
    });
    const aed = repayPrefill(a('acme', 'lent', 10_00, 'AED'), accounts, 'axis');
    expect(aed.ok && aed.prefill.counterAccountId).toBe('mashreq');
  });
  it('uses an account in another currency when there is none in its own', () => {
    const usd = repayPrefill(a('acme', 'lent', 10_00, 'USD'), accounts, 'axis');
    expect(usd.ok && usd.prefill.counterAccountId).toBe('axis');
    expect(repayPrefill(a('acme', 'lent', 10_00), [], null).ok).toBe(false);
  });
});
