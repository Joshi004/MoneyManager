import { todayLocal, type InboxDraft, type Transaction } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  accountName,
  defaultAccountId,
  detailsSummary,
  draftFromForm,
  draftState,
  duplicateDetail,
  duplicateText,
  editState,
  isForeign,
  lastAccountKind,
  newState,
  refundHref,
  settleCurrency,
  typeAndAccounts,
  withCurrency,
} from './transaction-form';

describe('detailsSummary', () => {
  it("lists what's filled in", () => {
    expect(detailsSummary({ merchant: 'Swiggy', note: '', labelCount: 1 })).toBe(
      'Swiggy · 1 label',
    );
    expect(
      detailsSummary({ merchant: ' Swiggy ', note: 'Dinner', labelCount: 2, time: '21:05' }),
    ).toBe('Swiggy · Dinner · 2 labels · at 21:05');
  });
  it('shortens a long note', () => {
    expect(
      detailsSummary({
        merchant: null,
        note: 'Birthday dinner with the whole team',
        labelCount: 0,
      }),
    ).toBe('Birthday dinner with th…');
  });
  it('says what the section holds when empty', () => {
    expect(detailsSummary({ merchant: '', note: ' ', labelCount: 0 })).toBe(
      'Add merchant, note, labels',
    );
    expect(detailsSummary({ merchant: '', note: '', labelCount: 0, merchantWord: 'payer' })).toBe(
      'Add payer, note, labels',
    );
    expect(detailsSummary({ merchant: null, note: '', labelCount: 0, merchantWord: null })).toBe(
      'Add note, labels',
    );
  });
});

describe('accountName', () => {
  it('adds the last 4 digits when there are any', () => {
    expect(accountName({ name: 'HDFC Savings', last4: '4321' })).toBe('HDFC Savings ··4321');
    expect(accountName({ name: 'Cash', last4: null })).toBe('Cash');
  });
});

const ACCOUNTS = [
  { id: 'lent', type: 'lent' as const, currency: 'INR' },
  { id: 'hdfc', type: 'bank' as const, currency: 'INR' },
  { id: 'card', type: 'credit_card' as const, currency: 'INR' },
  { id: 'mashreq', type: 'bank' as const, currency: 'AED' },
];
const noLast = () => null;

describe('newState', () => {
  it('starts an expense today on the last account for the type', () => {
    const f = newState(ACCOUNTS, new URLSearchParams(), (t) => (t === 'expense' ? 'card' : null));
    expect(f).toMatchObject({
      type: 'expense',
      accountId: 'card',
      date: todayLocal(),
      originalCurrency: '',
      amountMode: 'actual',
    });
  });
  it('reads the URL, the type first so it picks that type’s account', () => {
    const f = newState(
      ACCOUNTS,
      new URLSearchParams('type=income&date=2026-11-30&categoryId=c1&merchant=Acme'),
      (t) => (t === 'income' ? 'mashreq' : 'card'),
    );
    expect(f).toMatchObject({
      type: 'income',
      accountId: 'mashreq',
      date: '2026-11-30',
      categoryId: 'c1',
      merchant: 'Acme',
    });
    expect(newState(ACCOUNTS, new URLSearchParams('accountId=hdfc'), () => 'card').accountId).toBe(
      'hdfc',
    );
  });
  it('ignores a bad type or date and skips Lent as the usual account', () => {
    const f = newState(ACCOUNTS, new URLSearchParams('type=gift&date=2026-02-30'), noLast);
    expect(f.type).toBe('expense');
    expect(f.date).toBe(todayLocal());
    expect(f.accountId).toBe('hdfc');
  });
  it('sets a transfer’s To from ?toAccountId=, and the From default skips it (v0.40)', () => {
    const pay = newState(
      ACCOUNTS,
      new URLSearchParams('type=transfer&toAccountId=card'),
      () => 'card',
    );
    expect(pay).toMatchObject({ type: 'transfer', counterAccountId: 'card', accountId: 'hdfc' });
    // Named as the From too: the From moves off it.
    const same = newState(
      ACCOUNTS,
      new URLSearchParams('type=transfer&accountId=card&toAccountId=card'),
      noLast,
    );
    expect(same).toMatchObject({ counterAccountId: 'card', accountId: 'hdfc' });
    // An unknown account, or a type that has no To, sets nothing.
    expect(
      newState(ACCOUNTS, new URLSearchParams('type=transfer&toAccountId=gone'), noLast)
        .counterAccountId,
    ).toBe('');
    expect(
      newState(ACCOUNTS, new URLSearchParams('toAccountId=card'), noLast).counterAccountId,
    ).toBe('');
  });
});

describe('defaultAccountId and lastAccountKind', () => {
  it('falls back from a closed or unknown account', () => {
    expect(defaultAccountId(ACCOUNTS, 'gone')).toBe('hdfc');
    expect(defaultAccountId([], null)).toBe('');
  });
  it('shares the expense account with refunds; trades use the last one used', () => {
    expect(lastAccountKind('refund')).toBe('expense');
    expect(lastAccountKind('transfer')).toBe('transfer');
    expect(lastAccountKind('investment')).toBeUndefined();
  });
});

describe('settleCurrency', () => {
  const base = newState(ACCOUNTS, new URLSearchParams('accountId=hdfc'), noLast);
  const usd = withCurrency({ ...base, amount: '20' }, 'USD', 'INR');
  it('keeps a foreign spend that is still foreign', () => {
    expect(settleCurrency(usd, 'INR')).toBe(usd);
    expect(settleCurrency(base, 'INR')).toBe(base);
  });
  it('ends it on an account in that currency, or for a transfer', () => {
    expect(settleCurrency(usd, 'USD')).toMatchObject({ originalCurrency: '', amount: '20' });
    expect(settleCurrency({ ...usd, type: 'transfer' }, 'INR')).toMatchObject({
      originalCurrency: '',
      amount: '20',
      amountMode: 'actual',
    });
  });
});

describe('withCurrency', () => {
  const base = newState(ACCOUNTS, new URLSearchParams('accountId=hdfc'), noLast);
  it('moves the typed amount to the original amount and estimates the charge', () => {
    const f = withCurrency({ ...base, amount: '20' }, 'USD', 'INR');
    expect(f).toMatchObject({
      originalCurrency: 'USD',
      originalAmount: '20',
      amount: '',
      amountMode: 'estimate',
    });
    expect(isForeign(f, 'INR')).toBe(true);
  });
  it('keeps the actual charge when switching between foreign currencies', () => {
    const usd = { ...withCurrency({ ...base, amount: '20' }, 'USD', 'INR'), amount: '1700' };
    const aed = withCurrency({ ...usd, amountMode: 'actual' }, 'AED', 'INR');
    expect(aed).toMatchObject({
      originalCurrency: 'AED',
      originalAmount: '20',
      amount: '1700',
      amountMode: 'actual',
    });
  });
  it("turns the foreign spend off with the account's own currency", () => {
    const usd = withCurrency({ ...base, amount: '20' }, 'USD', 'INR');
    const back = withCurrency(usd, 'INR', 'INR');
    expect(back).toMatchObject({ originalCurrency: '', amount: '20', amountMode: 'actual' });
    expect(isForeign(back, 'INR')).toBe(false);
  });
  it('is never foreign for transfers and trades', () => {
    const usd = withCurrency(base, 'USD', 'INR');
    expect(isForeign({ ...usd, type: 'transfer' }, 'INR')).toBe(false);
    expect(isForeign({ ...usd, type: 'investment' }, 'INR')).toBe(false);
  });
});

const saved = (over: Partial<Transaction>): Transaction => ({
  id: 't1',
  date: '2026-12-01',
  type: 'expense',
  status: 'confirmed',
  source: 'manual',
  accountId: 'hdfc',
  currency: 'INR',
  amount: 1710_00,
  counterAccountId: null,
  counterAmount: null,
  categoryId: 'c1',
  merchant: 'Shop',
  note: null,
  refNo: null,
  location: null,
  occurredAt: null,
  utcOffset: null,
  latitude: null,
  longitude: null,
  originalAmount: 20_00,
  originalCurrency: 'USD',
  amountIsEstimate: true,
  baseAmount: 1710_00,
  counterBaseAmount: null,
  baseRate: null,
  fxRate: null,
  isAdjustment: false,
  instrumentId: null,
  folioId: null,
  quantity: null,
  charges: null,
  labels: [{ id: 'l1', name: 'Trip' }],
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
  ...over,
});

describe('editState', () => {
  it('reads a foreign spend back', () => {
    expect(editState(saved({}), ACCOUNTS)).toMatchObject({
      amount: '1710.00',
      originalCurrency: 'USD',
      originalAmount: '20.00',
      amountMode: 'estimate',
      labelIds: ['l1'],
    });
  });
  it('reads a cross-currency transfer’s amount received', () => {
    const f = editState(
      saved({
        type: 'transfer',
        currency: 'AED',
        accountId: 'mashreq',
        amount: 100_00,
        counterAccountId: 'hdfc',
        counterAmount: 2280_00,
        originalAmount: null,
        originalCurrency: null,
        amountIsEstimate: false,
        categoryId: null,
      }),
      ACCOUNTS,
    );
    expect(f).toMatchObject({ amount: '100.00', counterAmount: '2280.00', originalCurrency: '' });
  });
});

describe('draftState', () => {
  const draft: InboxDraft = {
    type: 'expense',
    accountId: 'card',
    counterAccountId: null,
    amount: null,
    currency: 'INR',
    originalAmount: 12_50,
    originalCurrency: 'USD',
    categoryId: 'c1',
    merchant: 'Cafe Test',
    note: null,
    refNo: null,
    date: '2026-12-20',
    occurredAt: null,
    utcOffset: null,
    latitude: null,
    longitude: null,
    folioId: null,
    quantity: null,
  };
  it('fills the form from the draft, estimating a foreign spend', () => {
    expect(draftState(draft, ACCOUNTS, () => 'hdfc')).toMatchObject({
      accountId: 'card',
      amount: '',
      originalCurrency: 'USD',
      originalAmount: '12.50',
      amountMode: 'estimate',
      merchant: 'Cafe Test',
      date: '2026-12-20',
    });
  });
  it('leaves an unmatched account empty', () => {
    expect(draftState({ ...draft, accountId: null }, ACCOUNTS, () => 'hdfc').accountId).toBe('');
  });
});

describe('refundHref', () => {
  it("prefills the expense's category, account and merchant", () => {
    expect(refundHref({ categoryId: 'c1', accountId: 'hdfc', merchant: 'A & B' })).toBe(
      '/add?type=refund&accountId=hdfc&categoryId=c1&merchant=A+%26+B',
    );
    expect(refundHref({ categoryId: null, accountId: 'hdfc', merchant: null })).toBe(
      '/add?type=refund&accountId=hdfc',
    );
  });
});

describe('draftFromForm (SPEC §6.7, v0.62)', () => {
  const message: InboxDraft = {
    type: 'expense',
    accountId: 'hdfc',
    counterAccountId: null,
    amount: 500_00,
    currency: 'INR',
    originalAmount: null,
    originalCurrency: null,
    categoryId: 'food',
    merchant: 'Cafe Test',
    note: null,
    refNo: 'UTR123456',
    date: '2026-12-20',
    occurredAt: '2026-12-20T08:00:00.000Z',
    utcOffset: 330,
    latitude: 12.5,
    longitude: 77.5,
    folioId: null,
    quantity: null,
  };
  const form = draftState(message, ACCOUNTS, () => null);
  const now = { currency: 'INR', amount: 500_00, originalAmount: null };

  it('an untouched form is the message', () => {
    expect(draftFromForm(form, message, now)).toEqual(message);
  });
  it('takes what the owner changed and keeps what only the message knows', () => {
    const changed = {
      ...form,
      type: 'transfer' as const,
      counterAccountId: 'card',
      date: '2026-12-22',
      merchant: ' ',
    };
    expect(draftFromForm(changed, message, { ...now, amount: 750_00 })).toEqual({
      ...message,
      type: 'transfer',
      counterAccountId: 'card',
      date: '2026-12-22',
      merchant: null,
      amount: 750_00,
    });
  });
  it('a To left from a transfer does not count for another type; no account is none', () => {
    const back = { ...form, accountId: '', counterAccountId: 'card' };
    expect(draftFromForm(back, message, { ...now, amount: null })).toMatchObject({
      accountId: null,
      counterAccountId: null,
      amount: null,
    });
  });
});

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
