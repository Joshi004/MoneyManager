import { describe, expect, it } from 'vitest';
import { shortcutPrefill } from './shortcuts';

const a = (id: string, type: string, balance = 0, currency = 'INR', status = 'active') =>
  ({ id, name: id, type, balance, currency, status }) as Parameters<
    typeof shortcutPrefill
  >[1][number];

describe('shortcutPrefill', () => {
  const accounts = [
    a('hdfc', 'bank', 185_350_00),
    a('axis', 'bank', 10_00),
    a('card', 'credit_card', -5_450_00),
    a('card2', 'credit_card', -100),
    a('mashreq', 'bank', 0, 'AED'),
    a('lent', 'lent', 1_000_00),
  ];

  it('pays the card that owes the most, from the last-used bank, for the amount owed', () => {
    expect(shortcutPrefill('card', accounts, 'axis')).toEqual({
      ok: true,
      prefill: { accountId: 'axis', counterAccountId: 'card', amount: 5_450_00 },
    });
  });

  it('ignores a last-used account in another currency', () => {
    const r = shortcutPrefill('card', accounts, 'mashreq');
    expect(r.ok && r.prefill.accountId).toBe('hdfc');
  });

  it('leaves the amount empty when nothing is owed', () => {
    const r = shortcutPrefill('card', [a('hdfc', 'bank'), a('card', 'credit_card', 0)], null);
    expect(r).toEqual({ ok: true, prefill: { accountId: 'hdfc', counterAccountId: 'card' } });
  });

  it('lends from the bank to Lent and repays the other way', () => {
    expect(shortcutPrefill('lend', accounts, null)).toEqual({
      ok: true,
      prefill: { accountId: 'hdfc', counterAccountId: 'lent' },
    });
    expect(shortcutPrefill('repay', accounts, null)).toEqual({
      ok: true,
      prefill: { accountId: 'lent', counterAccountId: 'hdfc' },
    });
  });

  it('explains what is missing', () => {
    expect(shortcutPrefill('card', [a('hdfc', 'bank')], null)).toEqual({
      ok: false,
      message: 'Add a credit card account first.',
    });
    expect(shortcutPrefill('lend', [a('hdfc', 'bank')], null).ok).toBe(false);
    expect(
      shortcutPrefill(
        'card',
        [a('card', 'credit_card'), a('hdfc', 'bank', 0, 'INR', 'closed')],
        null,
      ).ok,
    ).toBe(false);
  });
});
