import { describe, expect, it } from 'vitest';
import { duplicateDetail, duplicateText, typeAndAccounts } from './duplicate-text';

describe('duplicateText (SPEC §6.2, v0.47)', () => {
  const accounts = [
    { id: 'bank', name: 'HDFC Bank' },
    { id: 'card', name: 'Axis Card' },
  ];
  const categories = [
    { id: 'food', name: 'Food', parentId: null },
    { id: 'groceries', name: 'Groceries', parentId: 'food' },
  ] as unknown as Parameters<typeof duplicateText>[1]['categories'];
  const money = (minor: number, currency: string) => `${currency} ${minor / 100}`;
  const t = {
    type: 'expense' as const,
    merchant: 'Swiggy',
    categoryId: 'groceries',
    accountId: 'card',
    counterAccountId: null,
    amount: 45000,
    currency: 'INR',
    date: '2026-12-21',
  };
  const text = (over: Partial<typeof t> | Record<string, unknown>) =>
    duplicateText({ ...t, ...over } as typeof t, { accounts, categories }, money, '2026-12-22');

  it('names the merchant, the amount and the day', () => {
    expect(text({})).toBe('Swiggy · INR 450 · Yesterday');
    expect(text({ date: '2026-12-18' })).toBe('Swiggy · INR 450 · Fri 18 Dec');
  });
  it('falls back to the category path, a transfer to its accounts, a trade to its type', () => {
    expect(text({ merchant: ' ' })).toBe('Food › Groceries · INR 450 · Yesterday');
    expect(text({ merchant: null, categoryId: null })).toBe('Uncategorized · INR 450 · Yesterday');
    expect(
      text({ type: 'transfer', merchant: null, accountId: 'bank', counterAccountId: 'card' }),
    ).toBe('HDFC Bank → Axis Card · INR 450 · Yesterday');
    expect(text({ type: 'investment', merchant: null, categoryId: null })).toBe(
      'Invest · INR 450 · Yesterday',
    );
  });
});

describe('duplicateDetail (SPEC §6.7, v0.62)', () => {
  const names = {
    accounts: [
      { id: 'bank', name: 'HDFC Bank' },
      { id: 'card', name: 'Axis Card' },
    ],
    categories: [],
  };
  const money = (minor: number, currency: string) => `${currency} ${minor / 100}`;
  const t = {
    type: 'expense' as const,
    merchant: 'Swiggy',
    categoryId: null,
    accountId: 'card',
    counterAccountId: null,
    amount: 45000,
    currency: 'INR',
    date: '2026-12-21',
  };
  const text = (over: Partial<Parameters<typeof duplicateDetail>[0]>) =>
    duplicateDetail({ ...t, ...over }, names, money, '2026-12-22');

  it('names the date, the type, the accounts and the amount', () => {
    expect(text({})).toBe('Yesterday · Expense · Swiggy · Axis Card · INR 450');
    expect(
      text({ type: 'transfer', merchant: null, accountId: 'bank', counterAccountId: 'card' }),
    ).toBe('Yesterday · Transfer · HDFC Bank → Axis Card · INR 450');
  });
  it('names the type and the accounts alone, for the question', () => {
    expect(typeAndAccounts(t, names.accounts)).toBe('Expense · Axis Card');
    expect(
      typeAndAccounts(
        { type: 'transfer', accountId: 'bank', counterAccountId: 'card' },
        names.accounts,
      ),
    ).toBe('Transfer · HDFC Bank → Axis Card');
  });
  it("doesn't repeat a trade's type", () => {
    expect(text({ type: 'investment', merchant: null })).toBe(
      'Yesterday · Invest · Axis Card · INR 450',
    );
  });
});
