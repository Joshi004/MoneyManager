import { todayLocal, type InboxDraft, type Transaction } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  accountName,
  defaultAccountId,
  detailsSummary,
  draftFromForm,
  draftState,
  editState,
  isForeign,
  lastAccountKind,
  newState,
  refundHref,
  settleCurrency,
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
  it('ignores a bad type or date and skips an Owed balance as the usual account', () => {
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

describe('?amount= (SPEC §6.2 *Owed*, v0.63)', () => {
  const OWED = [
    ...ACCOUNTS,
    { id: 'acme', type: 'lent' as const, currency: 'AED' },
    { id: 'ravi', type: 'lent' as const, currency: 'USD' },
  ];
  const open = (query: string) => newState(OWED, new URLSearchParams(query), () => 'hdfc');
  it('Got paid back and Use for an expense: in the currency of the balance', () => {
    expect(open('type=transfer&accountId=acme&toAccountId=mashreq&amount=42050')).toMatchObject({
      accountId: 'acme',
      counterAccountId: 'mashreq',
      amount: '420.50',
    });
    expect(
      open('type=expense&accountId=acme&categoryId=c1&merchant=Rent&amount=200000'),
    ).toMatchObject({ accountId: 'acme', categoryId: 'c1', merchant: 'Rent', amount: '2000.00' });
  });
  it('Pay back: from an account in the balance’s currency', () => {
    expect(open('type=transfer&toAccountId=acme&amount=5000')).toMatchObject({
      accountId: 'mashreq',
      counterAccountId: 'acme',
      amount: '50.00',
      counterAmount: '',
    });
  });
  it('Pay back: never from a credit card, even the only one before the bank', () => {
    const card = { id: 'adcb', type: 'credit_card' as const, currency: 'AED' };
    const q = new URLSearchParams('type=transfer&toAccountId=acme&amount=5000');
    expect(newState([card, ...OWED], q, () => 'hdfc').accountId).toBe('mashreq');
  });
  it('Pay back without one: it is what arrives', () => {
    expect(open('type=transfer&toAccountId=ravi&amount=5000')).toMatchObject({
      accountId: 'hdfc',
      counterAccountId: 'ravi',
      amount: '',
      counterAmount: '50.00',
    });
  });
  it('Lend more: the last account used, no amount', () => {
    expect(open('type=transfer&toAccountId=acme')).toMatchObject({
      accountId: 'hdfc',
      amount: '',
      counterAmount: '',
    });
  });
  it('ignores a bad amount, and one of an account that can’t be used', () => {
    for (const amount of ['0', '-5', '1.5', 'x', '']) {
      expect(open(`accountId=hdfc&amount=${amount}`).amount).toBe('');
    }
    expect(open('accountId=gone&amount=5000')).toMatchObject({ amount: '', counterAmount: '' });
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

describe('editState with an owed part (SPEC §6.2 *Owed*)', () => {
  const accounts = [
    ...ACCOUNTS,
    { id: 'acme', name: 'Acme Homes', type: 'lent' as const, currency: 'AED', balance: 200_00 },
  ];
  const aed = {
    accountId: 'mashreq',
    currency: 'AED',
    amount: 300_00,
    originalAmount: null,
    originalCurrency: null,
    amountIsEstimate: false,
  };
  const part = {
    id: 'link',
    accountId: 'acme',
    amount: 200_00,
    currency: 'AED',
    baseAmount: null,
    note: 'Deposit',
  };
  it('reads the part back, with the linked entry’s id', () => {
    expect(editState(saved({ ...aed, part }), accounts).part).toEqual({
      id: 'link',
      newId: expect.any(String),
      person: 'Acme Homes',
      amount: '200.00',
      note: 'Deposit',
    });
    expect(editState(saved(aed), accounts).part).toBeNull();
  });
  it('all of an expense goes on following its amount; an income’s part stays as it is', () => {
    const all = { ...part, amount: 300_00 };
    expect(editState(saved({ ...aed, part: all }), accounts).part?.amount).toBe('');
    expect(editState(saved({ ...aed, type: 'income', part }), accounts).part?.amount).toBe(
      '200.00',
    );
  });
  it('a repayment that brought more than they owed was answered already', () => {
    const repaid = (amount: number) =>
      saved({ ...aed, type: 'transfer', accountId: 'acme', counterAccountId: 'mashreq', amount });
    // Without the 500 they owed 420: 80 was kept as theirs.
    const now = accounts.map((a) => (a.id === 'acme' ? { ...a, balance: -80_00 } : a));
    expect(editState(repaid(500_00), now).rest).toBe('theirs');
    expect(editState(repaid(100_00), accounts).rest).toBe('');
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
