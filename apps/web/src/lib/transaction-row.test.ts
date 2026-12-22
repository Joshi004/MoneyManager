import { STARTER_CATEGORIES, type Category } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  rowInstrument,
  rowParts,
  secondaryText,
  type RowAccount,
  type RowTxn,
} from './transaction-row';

// Synthetic data (R10).
const categories: Category[] = STARTER_CATEGORIES.map((c) => ({
  ...c,
  archivedAt: null,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
}));
const cat = (name: string) => categories.find((c) => c.name === name)!.id;

const accounts: RowAccount[] = [
  {
    id: 'card',
    name: 'Test Card',
    last4: '4321',
    type: 'credit_card',
    institution: null,
    currency: 'INR',
  },
  { id: 'bank', name: 'Test Bank', last4: null, type: 'bank', institution: null, currency: 'INR' },
  { id: 'aed', name: 'Test AED', last4: null, type: 'bank', institution: null, currency: 'AED' },
];
const fund = {
  id: 'fund',
  name: 'Index Fund',
  type: 'mf' as const,
  folios: [{ id: 'folio', platform: 'Broker' }],
};
const stock = { id: 'stock', name: 'Alpha Mills', type: 'equity' as const, folios: [] };

const base: RowTxn = {
  type: 'expense',
  date: '2026-12-20',
  accountId: 'card',
  counterAccountId: null,
  currency: 'INR',
  amount: 450_00,
  counterAmount: null,
  categoryId: cat('Food delivery'),
  merchant: 'Swiggy',
  note: null,
  occurredAt: null,
  utcOffset: null,
  originalAmount: null,
  originalCurrency: null,
  amountIsEstimate: false,
  instrumentId: null,
  folioId: null,
  quantity: null,
  labels: [],
  source: 'manual',
};
const parts = (t: Partial<RowTxn>, instrument?: typeof fund | typeof stock) =>
  rowParts({ ...base, ...t }, { accounts, categories, instrument });
const subtitleText = (p: ReturnType<typeof parts>) =>
  p.subtitle.map((s) =>
    s.kind === 'text' ? s.text : s.kind === 'account' ? s.account?.name : 'transfer',
  );
const money = (minor: number, currency: string, o?: { symbol?: boolean }) =>
  `${o?.symbol === false ? '' : `${currency}:`}${(minor / 100).toFixed(2)}`;

describe('rowParts', () => {
  it('an expense: category tile, merchant, path and account, minus sign', () => {
    const p = parts({});
    expect(p).toMatchObject({
      kind: 'category',
      typeIcon: null,
      title: 'Swiggy',
      categoryText: 'Food › Food delivery',
      tone: 'default',
      sign: '−',
      amount: { minor: 450_00, currency: 'INR' },
      secondary: null,
    });
    expect(p.category?.name).toBe('Food delivery');
    expect(subtitleText(p)).toEqual(['Food › Food delivery', 'Test Card']);
  });

  it('an expense without a merchant is titled by its category', () => {
    const p = parts({ merchant: null });
    expect(p.title).toBe('Food › Food delivery');
    expect(subtitleText(p)).toEqual(['Test Card']);
  });

  it('a refund reads as money back', () => {
    const p = parts({ type: 'refund' });
    expect(p).toMatchObject({
      tone: 'income',
      sign: '+',
      categoryText: 'Refund · Food › Food delivery',
    });
    expect(subtitleText(p)).toEqual(['Food › Food delivery', 'Test Card', 'Refund']);
  });

  it('a dividend names its instrument', () => {
    const p = parts(
      {
        type: 'income',
        categoryId: cat('Dividend'),
        merchant: null,
        instrumentId: 'stock',
        accountId: 'bank',
      },
      stock,
    );
    expect(p).toMatchObject({ title: 'Dividend', tone: 'income', sign: '+' });
    expect(subtitleText(p)).toEqual(['Alpha Mills', 'Test Bank']);
  });

  it('a card payment: transfer icon, both accounts, muted, no sign', () => {
    const p = parts({
      type: 'transfer',
      accountId: 'bank',
      counterAccountId: 'card',
      counterAmount: 450_00,
      categoryId: null,
      merchant: null,
    });
    expect(p).toMatchObject({
      kind: 'transfer',
      typeIcon: 'transfer',
      title: 'Card payment',
      categoryText: '',
      tone: 'muted',
      sign: '',
      secondary: null,
    });
    expect(p.subtitle).toEqual([{ kind: 'transfer', account: accounts[1], counter: accounts[0] }]);
  });

  it("on an account's page, its name is left out; a transfer keeps both sides", () => {
    const onPage = (t: Partial<RowTxn>) =>
      rowParts(
        { ...base, ...t },
        { accounts, categories, instrument: undefined, pageAccountId: 'card' },
      );
    expect(subtitleText(onPage({}))).toEqual(['Food › Food delivery']);
    expect(subtitleText(onPage({ accountId: 'bank' }))).toEqual([
      'Food › Food delivery',
      'Test Bank',
    ]);
    const transfer = onPage({
      type: 'transfer',
      accountId: 'bank',
      counterAccountId: 'card',
      counterAmount: 450_00,
      categoryId: null,
      merchant: null,
    });
    expect(transfer.subtitle).toEqual([
      { kind: 'transfer', account: accounts[1], counter: accounts[0] },
    ]);
  });

  it('a cross-currency transfer shows what arrived', () => {
    const p = parts({
      type: 'transfer',
      accountId: 'aed',
      currency: 'AED',
      amount: 1_000_00,
      counterAccountId: 'bank',
      counterAmount: 23_000_00,
      categoryId: null,
      merchant: null,
    });
    expect(p.secondary).toEqual({ kind: 'received', amount: 23_000_00, currency: 'INR' });
    expect(secondaryText(p.secondary, money)).toBe('→ INR:23000.00');
  });

  it('a foreign spend shows what the merchant charged, marked when estimated', () => {
    const p = parts({ originalAmount: 20_00, originalCurrency: 'USD', amountIsEstimate: true });
    expect(p.secondary).toEqual({
      kind: 'foreign',
      amount: 20_00,
      currency: 'USD',
      estimate: true,
    });
    expect(secondaryText(p.secondary, money)).toBe('USD 20.00 · est.');
  });

  it('a fund buy with units pending: the instrument, Buy · platform', () => {
    const p = parts(
      { type: 'investment', accountId: 'bank', categoryId: null, merchant: null, folioId: 'folio' },
      fund,
    );
    expect(p).toMatchObject({
      kind: 'trade',
      typeIcon: 'investment',
      title: 'Index Fund',
      categoryText: 'Buy · Broker',
      tone: 'muted',
      sign: '',
      secondary: { kind: 'units-pending' },
    });
    expect(subtitleText(p)).toEqual(['Buy', 'Broker', 'Test Bank']);
    expect(secondaryText({ kind: 'units', quantity: 10_000, unit: 'shares' }, money)).toBe(
      '10 shares',
    );
  });

  it('a draft that only knows a foreign amount shows it, marked est.', () => {
    const p = parts({ amount: null, originalAmount: 20_00, originalCurrency: 'USD' });
    expect(p.amount).toEqual({ minor: 20_00, currency: 'USD' });
    expect(secondaryText(p.secondary, money)).toBe('est.');
    expect(parts({ amount: null }).amount).toBeNull();
  });
});

describe('rowInstrument', () => {
  it('finds the instrument by id, or by a draft’s folio', () => {
    expect(rowInstrument({ instrumentId: 'stock', folioId: null }, [fund, stock])?.name).toBe(
      'Alpha Mills',
    );
    expect(rowInstrument({ instrumentId: null, folioId: 'folio' }, [fund, stock])?.name).toBe(
      'Index Fund',
    );
    expect(rowInstrument({ instrumentId: null, folioId: null }, [fund, stock])).toBeUndefined();
  });
});
