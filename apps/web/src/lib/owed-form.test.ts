import type { Transaction } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  balanceOf,
  balanceWithout,
  defaultPart,
  newBalance,
  plainAmount,
  readPart,
  surplusOf,
  type OwedBalance,
} from './owed-form';
import { fieldInForm, repaidEntry, splitEntry } from './owed-entry';
import { owedPeople, searchPeople } from './owed-people';

const owed = (id: string, name: string, over: Partial<OwedBalance> = {}): OwedBalance => ({
  id,
  name,
  type: 'lent',
  status: 'active',
  currency: 'AED',
  balance: 0,
  ...over,
});

describe('balanceOf', () => {
  const accounts = [
    owed('bank', 'Ravi', { type: 'bank' }),
    owed('old', 'Ravi', { status: 'closed' }),
    owed('ravi', 'Ravi '),
    owed('ravi-inr', 'Ravi', { currency: 'INR' }),
    owed('hidden', 'Meera', { hideBalance: true }),
  ];
  it('is the open balance with that name, in any case, in the currency', () => {
    expect(balanceOf(accounts, ' ravi', 'AED')?.id).toBe('ravi');
    expect(balanceOf(accounts, 'Ravi', 'INR')?.id).toBe('ravi-inr');
    expect(balanceOf(accounts, 'Ravi', 'USD')).toBeUndefined();
    expect(balanceOf(accounts, 'Meera', 'AED')).toBeUndefined();
    expect(balanceOf(accounts, '', 'AED')).toBeUndefined();
  });
  it('keeps the closed one a saved payment is on, but only for that name and currency', () => {
    expect(balanceOf(accounts, 'Ravi', 'AED', 'old')?.id).toBe('old');
    expect(balanceOf(accounts, 'Ravi', 'INR', 'old')?.id).toBe('ravi-inr');
  });
});

describe('owedPeople and searchPeople', () => {
  const accounts = [
    owed('a', 'Asha', { balance: 10_00, baseBalance: 230_00 }),
    owed('r1', 'Ravi', { balance: 5_00, baseBalance: 115_00 }),
    owed('r2', 'ravi', { currency: 'INR', balance: -900_00, baseBalance: -900_00 }),
    owed('t', 'Test Co', { baseBalance: 0 }),
    owed('c', 'Closed Co', { status: 'closed' }),
    owed('bank', 'Bank', { type: 'bank', baseBalance: 9_999_00 }),
  ];
  it('lists each open name once with its balances, the largest first', () => {
    expect(owedPeople(accounts).map((p) => [p.name, p.balances.length])).toEqual([
      ['Ravi', 2],
      ['Asha', 1],
      ['Test Co', 1],
    ]);
  });
  it('leaves out the balance the payment is made from', () => {
    expect(owedPeople(accounts, 'a').map((p) => p.name)).toEqual(['Ravi', 'Test Co']);
    expect(owedPeople(accounts, 'r1')[0]).toMatchObject({ balances: [{ id: 'r2' }] });
  });
  it('finds by part of the name and offers a new one unless it exists', () => {
    const people = owedPeople(accounts);
    expect(searchPeople(people, '')).toMatchObject({ found: people, newName: null });
    expect(searchPeople(people, 'RAV')).toMatchObject({
      found: [{ name: 'Ravi' }],
      newName: 'RAV',
    });
    expect(searchPeople(people, ' ravi ')).toMatchObject({ newName: null });
    expect(searchPeople(people, ' Acme Homes ')).toEqual({ found: [], newName: 'Acme Homes' });
  });
});

describe('how much is theirs', () => {
  it('starts as all of an expense and follows it', () => {
    expect(defaultPart('expense', 300_00, 0)).toBe(300_00);
    expect(defaultPart('expense', 350_00, 0)).toBe(350_00);
    expect(defaultPart('expense', null, 0)).toBeNull();
  });
  it('starts as what they owe on an income, at most all of it', () => {
    expect(defaultPart('income', 10_000_00, 420_00)).toBe(420_00);
    expect(defaultPart('income', 300_00, 420_00)).toBe(300_00);
    expect(defaultPart('income', 300_00, 0)).toBeNull();
    expect(defaultPart('income', 300_00, -5_00)).toBeNull();
  });
  it('is what was typed once something was', () => {
    expect(readPart('', 'AED', 300_00)).toMatchObject({ ok: true, minor: 300_00 });
    expect(readPart('300÷2', 'AED', 300_00)).toMatchObject({ ok: true, minor: 150_00 });
    expect(readPart('', 'AED', null).ok).toBe(false);
    expect(readPart('0', 'AED', 300_00).ok).toBe(false);
    expect([plainAmount(300_00, 'AED'), plainAmount(45_50, 'AED')]).toEqual(['300', '45.50']);
  });
});

const saved = (over: Partial<Transaction>): Transaction =>
  ({
    id: 't1',
    date: '2026-12-10',
    type: 'expense',
    status: 'confirmed',
    accountId: 'bank',
    currency: 'AED',
    amount: 300_00,
    baseAmount: null,
    counterAccountId: null,
    counterAmount: null,
    labels: [],
    deletedAt: null,
    ...over,
  }) as Transaction;
const part = (amount: number) => ({
  id: 'link',
  accountId: 'ravi',
  amount,
  currency: 'AED',
  baseAmount: null,
  note: null,
});

describe('balanceWithout', () => {
  const ravi = { id: 'ravi', balance: 200_00 };
  it('takes back what the edited payment did to the balance', () => {
    expect(balanceWithout(ravi, undefined)).toBe(200_00);
    expect(balanceWithout(ravi, saved({ part: part(200_00) }))).toBe(0);
    expect(balanceWithout(ravi, saved({ type: 'income', part: part(80_00) }))).toBe(280_00);
    expect(
      balanceWithout(
        ravi,
        saved({ type: 'transfer', accountId: 'ravi', counterAccountId: 'bank' }),
      ),
    ).toBe(500_00);
    expect(balanceWithout(ravi, saved({ accountId: 'other' }))).toBe(200_00);
  });
});

describe('surplusOf', () => {
  const bank = { type: 'bank' };
  const lent = { type: 'lent' };
  const ask = (amount: number | null, held: number, from = lent, to = bank) =>
    surplusOf({ type: 'transfer', amount }, from, to, held);
  it('is what a repayment brings beyond what they owe', () => {
    expect(ask(500_00, 420_00)).toEqual({ held: 420_00, rest: 80_00 });
  });
  it('is nothing for all of it or less, a balance that owes nothing, or another movement', () => {
    expect(ask(420_00, 420_00)).toBeNull();
    expect(ask(500_00, 0)).toBeNull();
    expect(ask(500_00, -10_00)).toBeNull();
    expect(ask(null, 420_00)).toBeNull();
    expect(ask(500_00, 420_00, bank)).toBeNull();
    expect(ask(500_00, 420_00, lent, lent)).toBeNull();
    expect(surplusOf({ type: 'expense', amount: 500_00 }, lent, undefined, 420_00)).toBeNull();
  });
});

const body = {
  type: 'income' as 'income' | 'transfer',
  date: '2026-12-10',
  accountId: 'bank',
  counterAccountId: null as string | null,
  amount: 420_00,
  counterAmount: null as number | null,
  originalAmount: null as number | null,
  originalCurrency: null as string | null,
  amountIsEstimate: false,
  categoryId: 'salary' as string | null,
  merchant: 'Test Co' as string | null,
  note: 'Travel claim',
  labelIds: ['l1'],
  part: { id: 'p1', accountId: 'ravi', amount: 420_00, note: null } as {
    id: string;
    accountId: string;
    amount: number;
    note: string | null;
  } | null,
};

describe('repaidEntry', () => {
  it('is a transfer from their balance, without a category or part', () => {
    expect(repaidEntry(body, 'ravi')).toEqual({
      ...body,
      type: 'transfer',
      accountId: 'ravi',
      counterAccountId: 'bank',
      categoryId: null,
      merchant: null,
      part: null,
    });
  });
  it('sends what they owed and what arrived when it came in another currency', () => {
    const abroad = {
      ...body,
      amount: 10_500_00,
      originalAmount: 420_00,
      originalCurrency: 'AED',
      amountIsEstimate: true,
    };
    expect(repaidEntry(abroad, 'ravi')).toMatchObject({
      accountId: 'ravi',
      amount: 420_00,
      counterAccountId: 'bank',
      counterAmount: 10_500_00,
      originalAmount: null,
      originalCurrency: null,
      amountIsEstimate: false,
    });
  });
});

describe('splitEntry', () => {
  const repayment: typeof body = {
    ...body,
    type: 'transfer',
    accountId: 'ravi',
    counterAccountId: 'bank',
    amount: 500_00,
    categoryId: null,
    merchant: null,
    part: null,
  };
  const claim = { id: 'p2', amount: 420_00, currency: 'AED' };
  it('is an income with what they owed as its part', () => {
    expect(splitEntry(repayment, claim, 'bonus')).toMatchObject({
      type: 'income',
      accountId: 'bank',
      counterAccountId: null,
      amount: 500_00,
      originalAmount: null,
      originalCurrency: null,
      categoryId: 'bonus',
      part: { id: 'p2', accountId: 'ravi', amount: 420_00, note: null },
    });
  });
  it('keeps the balance’s currency as the original one when it arrived in another', () => {
    expect(splitEntry({ ...repayment, counterAmount: 12_500_00 }, claim, 'bonus')).toMatchObject({
      amount: 12_500_00,
      counterAmount: null,
      originalAmount: 500_00,
      originalCurrency: 'AED',
    });
  });
});

describe('fieldInForm', () => {
  it('puts an error about what was sent at the field the owner sees', () => {
    expect(fieldInForm('part.amount', 'asEntered', true)).toBe('part.amount');
    expect(fieldInForm('newOwed', 'asEntered', true)).toBe('part.accountId');
    expect(fieldInForm('newOwed', 'asEntered', false)).toBe('counterAccountId');
    expect(fieldInForm('accountId', 'repaid', true)).toBe('part.accountId');
    expect(fieldInForm('counterAccountId', 'repaid', true)).toBe('accountId');
    expect(fieldInForm('accountId', 'split', false)).toBe('counterAccountId');
    expect(fieldInForm('part.accountId', 'split', false)).toBe('accountId');
    expect(fieldInForm('part', 'split', false)).toBe('rest');
    expect(fieldInForm('date', 'split', false)).toBe('date');
  });
});

it('newBalance starts at 0 on the first of the month', () => {
  expect(newBalance('n', 'Ravi', 'AED', '2026-12-17')).toMatchObject({
    id: 'n',
    name: 'Ravi',
    type: 'lent',
    currency: 'AED',
    openingDate: '2026-12-01',
    openingBalance: 0,
    balance: 0,
  });
});
