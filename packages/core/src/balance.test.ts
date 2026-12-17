import { describe, expect, it } from 'vitest';
import { accountBalance, balancesFor, transactionEffect } from './balance';
import { acct, txn } from './test-helpers';

const HDFC = acct('hdfc', 100_000_00);
const CARD = acct('card', -5_000_00);
const LENT = acct('lent', 0);

describe('transactionEffect', () => {
  it('applies the sign for each type', () => {
    expect(transactionEffect(txn({ type: 'expense', accountId: 'a', amount: 100 }), 'a')).toBe(
      -100,
    );
    expect(transactionEffect(txn({ type: 'income', accountId: 'a', amount: 100 }), 'a')).toBe(100);
    expect(transactionEffect(txn({ type: 'refund', accountId: 'a', amount: 100 }), 'a')).toBe(100);
    const t = txn({ type: 'transfer', accountId: 'a', counterAccountId: 'b', amount: 100 });
    expect(transactionEffect(t, 'a')).toBe(-100);
    expect(transactionEffect(t, 'b')).toBe(100);
    expect(transactionEffect(t, 'c')).toBe(0);
  });

  it('uses counterAmount on the destination when set', () => {
    const t = txn({
      type: 'transfer',
      accountId: 'a',
      counterAccountId: 'b',
      amount: 100,
      counterAmount: 95,
    });
    expect(transactionEffect(t, 'b')).toBe(95);
  });
});

describe('accountBalance', () => {
  // The owner's verification scenario (IMPLEMENTATION_PLAN Phase 1, 🧪 steps 2–6).
  const txns = [
    txn({ type: 'expense', accountId: 'card', amount: 450_00 }),
    txn({ type: 'income', accountId: 'hdfc', amount: 90_800_00 }),
    txn({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'card', amount: 5_450_00 }),
    txn({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'lent', amount: 1_000_00 }),
  ];

  it('a card spend makes the card balance more negative', () => {
    expect(accountBalance(CARD, txns.slice(0, 1))).toBe(-5_450_00);
  });

  it('paying the card bill brings the card to zero and reduces the bank', () => {
    expect(accountBalance(CARD, txns.slice(0, 3))).toBe(0);
    expect(accountBalance(HDFC, txns.slice(0, 3))).toBe(185_350_00);
  });

  it('lending moves money to the Lent account', () => {
    expect(accountBalance(LENT, txns)).toBe(1_000_00);
    expect(accountBalance(HDFC, txns)).toBe(184_350_00);
  });

  it('repayment moves it back', () => {
    const repaid = [
      ...txns,
      txn({ type: 'transfer', accountId: 'lent', counterAccountId: 'hdfc', amount: 1_000_00 }),
    ];
    expect(accountBalance(LENT, repaid)).toBe(0);
    expect(accountBalance(HDFC, repaid)).toBe(185_350_00);
  });

  it('ignores pending, ignored and deleted transactions', () => {
    const others = [
      txn({ type: 'expense', accountId: 'hdfc', amount: 1, status: 'pending' }),
      txn({ type: 'expense', accountId: 'hdfc', amount: 1, status: 'ignored' }),
      txn({ type: 'expense', accountId: 'hdfc', amount: 1, deletedAt: '2026-12-11T00:00:00Z' }),
    ];
    expect(accountBalance(HDFC, others)).toBe(100_000_00);
  });

  it('counts only transactions on or after the opening date', () => {
    const account = acct('x', 1000, '2026-12-01');
    const list = [
      txn({ type: 'expense', accountId: 'x', amount: 100, date: '2026-11-30' }),
      txn({ type: 'expense', accountId: 'x', amount: 10, date: '2026-12-01' }),
    ];
    expect(accountBalance(account, list)).toBe(990);
  });

  it('supports a balance as of a date', () => {
    const list = [
      txn({ type: 'income', accountId: 'hdfc', amount: 100, date: '2026-12-01' }),
      txn({ type: 'income', accountId: 'hdfc', amount: 10, date: '2026-12-31' }),
    ];
    expect(accountBalance(HDFC, list, '2026-12-30')).toBe(100_000_00 + 100);
  });
});

describe('balancesFor', () => {
  it('matches accountBalance for every account', () => {
    const accounts = [HDFC, CARD, LENT];
    const txns = [
      txn({ type: 'expense', accountId: 'card', amount: 450_00 }),
      txn({ type: 'income', accountId: 'hdfc', amount: 90_800_00 }),
      txn({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'card', amount: 5_450_00 }),
      txn({ type: 'transfer', accountId: 'hdfc', counterAccountId: 'lent', amount: 1_000_00 }),
      txn({
        type: 'transfer',
        accountId: 'hdfc',
        counterAccountId: 'lent',
        amount: 5,
        date: '2025-01-01',
      }),
    ];
    const balances = balancesFor(accounts, txns);
    for (const a of accounts) expect(balances.get(a.id)).toBe(accountBalance(a, txns));
    expect(Object.fromEntries(balances)).toEqual({ hdfc: 184_350_00, card: 0, lent: 1_000_00 });
  });
});
