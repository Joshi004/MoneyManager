/** What a new row is suggested as, and the transaction it becomes (SPEC §6.8). */
import { StatementTransactionSchema, newId, transactionEffect } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  missingFromDraft,
  reconcile,
  statementTransaction,
  typesFor,
  type ReconcileInput,
  type StatementDraft,
  type StatementRow,
} from '../../src/statements/index';
import {
  ACCOUNTS,
  BIZ,
  CARD,
  CASH,
  HDFC,
  NEO,
  SBI,
  account,
  categoryId,
  input,
  row,
  statement,
} from './matching';

/** The draft of one new row. */
function draftOf(r: StatementRow, over: Partial<ReconcileInput> = {}) {
  const got = reconcile(input(statement([r]), over)).rows[0]!;
  if (got.state !== 'new') throw new Error(got.state);
  return { ...got.draft, missing: got.missing };
}
const day = '2026-12-15';

describe('the type and the other account', () => {
  it('an account of the owner named by its digits is a transfer', () => {
    expect(draftOf(row(day, -500, { counter: { digits: '3333', bank: 'sbi' } }))).toMatchObject({
      type: 'transfer',
      otherAccountId: 'sbi',
      categoryId: null,
      missing: [],
    });
    expect(
      draftOf(row(day, -500, { counter: { digits: '2323', card: true }, hint: 'card_payment' })),
    ).toMatchObject({ type: 'transfer', otherAccountId: 'card' });
  });

  it('the same digits at another bank are someone else’s', () => {
    const r = row(day, -500, { counter: { digits: '3333', bank: 'pnb' }, party: 'A Friend' });
    expect(draftOf(r)).toMatchObject({ type: 'expense', missing: ['category'] });
  });

  it('the owner’s name needs a bank where he has one account', () => {
    const own = { party: 'ASHA RAO' };
    expect(draftOf(row(day, 500, { ...own, counter: { bank: 'sbi' } }))).toMatchObject({
      type: 'transfer',
      otherAccountId: 'sbi',
    });
    for (const counter of [null, { bank: 'pnb' }, { digits: '9999', bank: 'sbi' }])
      expect(draftOf(row(day, 500, { ...own, counter }))).toMatchObject({
        type: 'transfer',
        otherAccountId: null,
        missing: ['account'],
      });
    const second = account({ ...SBI, id: 'sbi2', last4: '7777' });
    expect(
      draftOf(row(day, 500, { ...own, counter: { bank: 'sbi' } }), {
        accounts: [...ACCOUNTS, second],
      }).missing,
    ).toEqual(['account']);
  });

  it('never uses a closed account, or one that starts later', () => {
    const r = row(day, -500, { counter: { digits: '3333' } });
    for (const over of [{ status: 'closed' as const }, { openingDate: '2026-12-20' }])
      expect(draftOf(r, { accounts: [HDFC, { ...SBI, ...over }] })).toMatchObject({
        type: 'transfer',
        missing: ['account'],
      });
  });

  it('an ATM withdrawal goes to the only cash account', () => {
    const atm = row(day, -500, { hint: 'atm' });
    expect(draftOf(atm)).toMatchObject({ type: 'transfer', otherAccountId: 'cash' });
    const more = [...ACCOUNTS, account({ ...CASH, id: 'cash2' })];
    expect(draftOf(atm, { accounts: more }).missing).toEqual(['account']);
    expect(draftOf(atm, { accounts: [HDFC] }).missing).toEqual(['account']);
  });

  it('on a card: a payment asks for its account, other credits are refunds or cashback', () => {
    const card = (r: StatementRow) => draftOf(r, { account: CARD });
    expect(card(row(day, 500, { hint: 'card_payment' }))).toMatchObject({
      type: 'transfer',
      missing: ['account'],
    });
    expect(card(row(day, 500, { merchant: 'UNIQLO' }))).toMatchObject({
      type: 'refund',
      categoryId: categoryId('Shopping › Clothing'),
    });
    expect(card(row(day, 500, { hint: 'cashback' }))).toMatchObject({
      type: 'income',
      categoryId: categoryId('Cashback & rewards'),
    });
    expect(card(row(day, 10, { hint: 'fuel_waiver' }))).toMatchObject({
      type: 'refund',
      categoryId: categoryId('Transport › Fuel'),
    });
  });

  it('salary from the business account is a transfer, also when Neo’s statement comes first', () => {
    const r = row(day, 9000, { counter: { digits: '4444' }, description: 'SALARY' });
    expect(draftOf(r, { account: NEO })).toMatchObject({
      type: 'transfer',
      otherAccountId: 'biz',
      missing: [],
    });
    expect(draftOf(row(day, 9000, { party: 'Client LLC' }), { account: BIZ })).toMatchObject({
      type: 'income',
      merchant: 'Client LLC',
      missing: ['category'],
    });
  });

  it('a payment to a fund house needs its holding', () => {
    const r = row(day, -500, { description: 'ACH D- EXAMPLE MUTUAL FUND' });
    expect(draftOf(r)).toMatchObject({ type: 'investment', missing: ['holding'] });
  });
});

describe('the category', () => {
  const coffee = categoryId('Food › Coffee & snacks');
  const gifts = categoryId('Gifts & donations');
  const remember = (...pairs: [string, string][]) => ({
    payeeCategories: pairs.map(([merchant, id]) => ({ merchant, categoryId: id })),
  });
  const at = (merchant: string, over: Partial<ReconcileInput>) =>
    draftOf(row(day, -500, { merchant }), over).categoryId;

  it('is the payee’s last one: the same name, then a shared start, then the rules', () => {
    expect(at('BLUE CUP', remember(['blue cup', coffee]))).toBe(coffee);
    expect(at('BLUE CUP TESTPUR', remember(['Blue Cup', coffee]))).toBe(coffee);
    expect(at('BLUE CUP', remember(['blue cup testgarh', gifts], ['blue cup', coffee]))).toBe(
      coffee,
    );
    expect(at('SWIGGY', {})).toBe(categoryId('Food › Food delivery'));
    expect(at('NOBODY KNOWS', {})).toBeNull();
  });

  it('needs 6 shared letters and a category that fits', () => {
    expect(at('BLUE BIRD', remember(['blue', coffee]))).toBeNull();
    expect(at('BLUE CUP', remember(['blue cup', categoryId('Salary')]))).toBeNull();
    const archived = input(statement([])).categories.map((c) =>
      c.id === coffee ? { ...c, archivedAt: '2026-01-01' } : c,
    );
    expect(at('BLUE CUP', { ...remember(['blue cup', coffee]), categories: archived })).toBeNull();
  });

  it('comes from the hint for the bank’s own rows', () => {
    const of = (amount: number, over: Partial<StatementRow>, on = HDFC) =>
      draftOf(row(day, amount, over), { account: on }).categoryId;
    expect(of(120, { hint: 'interest' })).toBe(categoryId('Interest'));
    expect(of(-120, { hint: 'interest' }, CARD)).toBe(categoryId('Fees & Charges › Card interest'));
    expect(of(-120, { hint: 'fees' })).toBe(categoryId('Fees & Charges › Bank fees'));
    expect(of(-120, { hint: 'fees', description: 'FCY MARKUP GST' }, CARD)).toBe(
      categoryId('Fees & Charges › Forex markup'),
    );
  });
});

describe('the text and amounts kept', () => {
  it('fit the API’s limits', () => {
    const d = draftOf(
      row(day, -85000, {
        description: 'x'.repeat(900),
        merchant: `PYU*${'y'.repeat(200)}`,
        refs: ['REF12345678', 'OTHER123456'],
        original: { amount: 1000, currency: 'USD' },
      }),
    );
    expect([d.note?.length, d.merchant?.length, d.refNo]).toEqual([500, 100, 'REF12345678']);
    expect([d.originalAmount, d.originalCurrency]).toEqual([1000, 'USD']);
  });
});

describe('a finished draft', () => {
  const draft = (over: Partial<StatementDraft>): StatementDraft => ({
    type: 'expense',
    date: day,
    otherAccountId: null,
    otherAmount: null,
    categoryId: categoryId('Groceries'),
    merchant: 'Shop',
    note: 'text',
    refNo: null,
    originalAmount: null,
    originalCurrency: null,
    ...over,
  });
  const make = (amount: number, d: StatementDraft, on = HDFC) =>
    statementTransaction(row(day, amount), d, on, ACCOUNTS, newId());

  it.each([
    [-500, draft({}), HDFC],
    [500, draft({ type: 'refund' }), CARD],
    [500, draft({ type: 'income', categoryId: categoryId('Salary') }), HDFC],
    [-500, draft({ type: 'transfer', otherAccountId: 'sbi' }), HDFC],
    [500, draft({ type: 'transfer', otherAccountId: 'sbi' }), HDFC],
    [-500, draft({ type: 'transfer', otherAccountId: 'neo', otherAmount: 21 }), HDFC],
    [500, draft({ type: 'transfer', otherAccountId: 'neo', otherAmount: 21 }), HDFC],
  ])('of %i has that effect on the account', (amount, d, on) => {
    const t = make(amount, d, on);
    const effect = (id: string) =>
      transactionEffect(
        {
          status: 'confirmed',
          deletedAt: null,
          date: t.date,
          type: t.type,
          accountId: t.accountId,
          amount: t.amount,
          counterAccountId: t.counterAccountId ?? null,
          counterAmount: t.counterAmount ?? null,
        },
        id,
      );
    expect(effect(on.id)).toBe(amount);
    if (d.otherAccountId === 'neo') expect(effect('neo')).toBe(-Math.sign(amount) * 21);
    if (d.otherAccountId === 'sbi') expect(effect('sbi')).toBe(-amount);
  });

  it('is what the API accepts', () => {
    const [mine, theirs] = [
      { ...HDFC, id: newId() },
      { ...SBI, id: newId() },
    ];
    for (const d of [draft({}), draft({ type: 'transfer', otherAccountId: theirs.id })]) {
      const t = statementTransaction(row(day, -500), d, mine, [mine, theirs], newId());
      expect(StatementTransactionSchema.safeParse(t).error).toBeUndefined();
    }
  });

  it('is refused while something is missing or the direction is wrong', () => {
    expect(() => make(-500, draft({ categoryId: null }))).toThrow('category');
    expect(() => make(-500, draft({ type: 'investment' }))).toThrow('holding');
    expect(() => make(500, draft({}))).toThrow('expense');
    expect(typesFor(-1)).toEqual(['expense', 'transfer', 'investment']);
    expect(typesFor(1)).toEqual(['income', 'refund', 'transfer', 'redemption']);
  });

  it('says what an edit still needs', () => {
    const missing = (over: Partial<StatementDraft>) =>
      missingFromDraft(draft(over), HDFC, ACCOUNTS);
    expect(missing({})).toEqual([]);
    expect(missing({ type: 'transfer' })).toEqual(['account']);
    expect(missing({ type: 'transfer', otherAccountId: 'hdfc' })).toEqual(['account']);
    expect(missing({ type: 'transfer', otherAccountId: 'neo' })).toEqual(['otherAmount']);
  });
});
