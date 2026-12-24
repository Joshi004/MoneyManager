import { STARTER_CATEGORIES, type Category } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  opensId,
  owedText,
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
  { id: 'co', name: 'Test Co', last4: null, type: 'lent', institution: null, currency: 'AED' },
  {
    id: 'homes',
    name: 'Acme Homes',
    last4: null,
    type: 'lent',
    institution: null,
    currency: 'AED',
  },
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

const part = (amount: number, accountId = 'co') => ({
  id: 'part',
  accountId,
  amount,
  currency: 'AED',
  baseAmount: null,
  note: null,
});

describe('a payment with somebody else’s part (SPEC §6.2 Owed)', () => {
  const dinner = {
    accountId: 'aed',
    currency: 'AED',
    amount: 300_00,
    merchant: 'Skyline Hotel',
    categoryId: cat('Restaurants'),
  };

  it('keeps its full amount, with who owes how much of it', () => {
    const p = parts({ ...dinner, part: part(200_00) });
    expect(p).toMatchObject({
      title: 'Skyline Hotel',
      amount: { minor: 300_00, currency: 'AED' },
      sign: '−',
      tone: 'default',
    });
    expect(owedText(p.owed!, money)).toBe('AED:200.00 owed by Test Co');
  });

  it('is muted when all of it is owed: none of it is the owner’s spending', () => {
    const p = parts({ ...dinner, part: part(300_00) });
    expect(p).toMatchObject({ tone: 'muted', sign: '−' });
    expect(owedText(p.owed!, money)).toBe('AED:300.00 owed by Test Co');
  });

  it('compares a foreign spend in the currency it was made in', () => {
    const card = { originalAmount: 100_00, originalCurrency: 'AED', amount: 2_350_00 };
    expect(parts({ ...card, part: part(100_00) }).tone).toBe('muted');
    expect(parts({ ...card, part: part(60_00) }).tone).toBe('default');
  });

  it('an income names who paid back how much; it stays an income', () => {
    const p = parts({
      type: 'income',
      accountId: 'aed',
      currency: 'AED',
      amount: 10_000_00,
      merchant: 'Payroll',
      categoryId: cat('Salary'),
      part: part(420_00),
    });
    expect(p).toMatchObject({ title: 'Payroll', tone: 'income', sign: '+', kind: 'category' });
    expect(owedText(p.owed!, money)).toBe('AED:420.00 paid back by Test Co');
    expect(owedText({ ...p.owed!, who: undefined }, money)).toBe('AED:420.00 paid back');
  });

  it('reads the same on the page of the account that paid', () => {
    const t = { ...base, ...dinner, part: part(200_00) };
    const p = rowParts(t, { accounts, categories, instrument: undefined, pageAccountId: 'aed' });
    expect(p).toMatchObject({ amount: { minor: 300_00 }, sign: '−', owed: { amount: 200_00 } });
  });
});

describe('a row on an Owed balance (SPEC §6.2 Owed)', () => {
  const on = (
    balance: 'co' | 'homes',
    t: Partial<RowTxn>,
    payment?: { accountId: string; amount: number; originalAmount: number | null },
  ) =>
    rowParts(
      { ...base, currency: 'AED', merchant: null, categoryId: null, ...t },
      { accounts, categories, instrument: undefined, pageAccountId: balance, payment },
    );
  const line = (p: ReturnType<typeof on>) =>
    `${p.sign}${money(p.amount!.minor, p.amount!.currency)} ${p.title}`;

  it('an owed part: what it was for, and how much the whole payment was', () => {
    const deposit = {
      type: 'refund' as const,
      accountId: 'homes',
      partOfId: 'pay',
      amount: 6_500_00,
      categoryId: cat('Rent'),
      merchant: 'Acme Homes',
      note: 'Deposit',
    };
    const p = on('homes', deposit, { accountId: 'aed', amount: 9_000_00, originalAmount: null });
    expect(line(p)).toBe('+AED:6500.00 Deposit');
    expect(subtitleText(p)).toEqual([expect.stringMatching(/Rent$/), 'Test AED']);
    expect(secondaryText(p.secondary, money)).toBe('of AED:9000.00');
    expect(p).toMatchObject({ tone: 'default', note: null, owed: null, merchant: null });
    // The Mac's columns: its category and the account that paid, not a refund on the balance.
    expect(p.categoryText).toMatch(/^(?!Refund).*Rent$/);
    expect(p.account?.name).toBe('Test AED');
    expect(on('homes', { ...deposit, merchant: 'Harbour Realty' }).merchant).toBe('Harbour Realty');
    // Without a note: the merchant, unless it is the balance's own name; then the category.
    expect(on('co', { ...deposit, accountId: 'co', note: null }).title).toBe('Acme Homes');
    expect(on('homes', { ...deposit, note: null }).title).toMatch(/Rent$/);
    // On a rupee card, the payment in the currency it was made in.
    const onCard = { accountId: 'card', amount: 2_00_000_00, originalAmount: 9_000_00 };
    expect(secondaryText(on('homes', deposit, onCard).secondary, money)).toBe('of AED:9000.00');
    // Until the payment is known, the line does without.
    expect(on('homes', deposit).secondary).toBeNull();
  });

  it('an expense taken from it', () => {
    const p = on('homes', {
      accountId: 'homes',
      amount: 2_000_00,
      categoryId: cat('Rent'),
      merchant: 'ACME homes ',
      note: 'January',
    });
    expect(line(p)).toMatch(/^−AED:2000\.00 .*Rent$/);
    expect(p).toMatchObject({ tone: 'default', note: 'January', subtitle: [] });
  });

  it('a transfer either way: what it did to the balance, and the other account', () => {
    const back = on('co', {
      type: 'transfer',
      accountId: 'co',
      counterAccountId: 'aed',
      amount: 420_00,
    });
    expect(line(back)).toBe('−AED:420.00 Paid back');
    expect(subtitleText(back)).toEqual(['Test AED']);
    const lent = on('co', {
      type: 'transfer',
      accountId: 'aed',
      counterAccountId: 'co',
      amount: 500_00,
    });
    expect(line(lent)).toBe('+AED:500.00 You paid');
    expect(subtitleText(lent)).toEqual(['Test AED']);
    expect(lent.secondary).toBeNull();
  });

  it('a transfer in another currency: the balance’s own amount first', () => {
    const lent = on('co', {
      type: 'transfer',
      accountId: 'bank',
      currency: 'INR',
      amount: 11_650_00,
      counterAccountId: 'co',
      counterAmount: 500_00,
    });
    expect(line(lent)).toBe('+AED:500.00 You paid');
    expect(secondaryText(lent.secondary, money)).toBe('from INR:11650.00');
    const back = on('co', {
      type: 'transfer',
      accountId: 'co',
      amount: 420_00,
      counterAccountId: 'bank',
      counterAmount: 9_700_00,
    });
    expect(line(back)).toBe('−AED:420.00 Paid back');
    expect(secondaryText(back.secondary, money)).toBe('→ INR:9700.00');
  });

  it('a payment received: one line with what it paid back', () => {
    const p = on('co', {
      type: 'income',
      accountId: 'aed',
      amount: 10_000_00,
      categoryId: cat('Salary'),
      merchant: 'Payroll',
      part: part(420_00),
    });
    expect(line(p)).toBe('−AED:420.00 Paid back');
    expect(subtitleText(p)).toEqual(['Payroll', 'Test AED']);
    expect(secondaryText(p.secondary, money)).toBe('of AED:10000.00');
    expect(p).toMatchObject({ kind: 'transfer', tone: 'default', owed: null, merchant: 'Payroll' });
  });

  it('an expense from it with someone else’s part names them', () => {
    const p = on('homes', { accountId: 'homes', amount: 900_00, part: part(300_00) });
    expect(owedText(p.owed!, money)).toBe('AED:300.00 owed by Test Co');
  });
});

describe('opensId', () => {
  it('is the payment of a linked entry', () => {
    expect(opensId({ id: 'a', partOfId: 'pay' })).toBe('pay');
    expect(opensId({ id: 'a', partOfId: null })).toBe('a');
    expect(opensId({ id: 'a' })).toBe('a');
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
