import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import {
  counterAmountFor,
  normalizeTxnDraft,
  validateAccountDigits,
  validateAccountUpdate,
  validateCategoryCreate,
  validateCategoryOrder,
  validateCategoryUpdate,
  validateTransaction,
  type DigitAccount,
  type RuleAccount,
  type RuleCategory,
  type TxnDraft,
} from './validate';

const account = (over: Partial<RuleAccount> = {}): RuleAccount => ({
  id: 'hdfc',
  name: 'HDFC',
  status: 'active',
  currency: 'INR',
  openingDate: '2026-01-01',
  deletedAt: null,
  ...over,
});
const category = (over: Partial<RuleCategory> = {}): RuleCategory => ({
  id: 'food',
  name: 'Food',
  kind: 'expense',
  parentId: null,
  isSystem: false,
  archivedAt: null,
  deletedAt: null,
  ...over,
});
const draft = (over: Partial<TxnDraft> = {}): TxnDraft => ({
  type: 'expense',
  date: '2026-12-10',
  accountId: 'hdfc',
  counterAccountId: null,
  categoryId: 'food',
  amount: 450_00,
  ...over,
});

function errorOf(fn: () => void): { code: string; message: string; field?: string } {
  try {
    fn();
  } catch (e) {
    if (e instanceof DomainError) return { code: e.code, message: e.message, field: e.field };
    throw e;
  }
  throw new Error('expected a DomainError');
}

describe('validateTransaction', () => {
  it('accepts a normal expense, income and refund', () => {
    expect(() =>
      validateTransaction(draft(), { account: account(), category: category() }),
    ).not.toThrow();
    expect(() =>
      validateTransaction(draft({ type: 'income', categoryId: 'salary' }), {
        account: account(),
        category: category({ id: 'salary', name: 'Salary', kind: 'income' }),
      }),
    ).not.toThrow();
    expect(() =>
      validateTransaction(draft({ type: 'refund' }), { account: account(), category: category() }),
    ).not.toThrow();
  });

  it('rejects a zero or fractional amount', () => {
    expect(
      errorOf(() =>
        validateTransaction(draft({ amount: 0 }), { account: account(), category: category() }),
      ).field,
    ).toBe('amount');
    expect(
      errorOf(() =>
        validateTransaction(draft({ amount: 1.5 }), { account: account(), category: category() }),
      ).field,
    ).toBe('amount');
  });

  it('requires a category for expense, income and refund', () => {
    const e = errorOf(() =>
      validateTransaction(draft({ categoryId: null }), { account: account() }),
    );
    expect(e).toMatchObject({
      code: 'VALIDATION_ERROR',
      field: 'categoryId',
      message: 'Choose a category',
    });
  });

  it('rejects a category of the wrong kind', () => {
    const e = errorOf(() =>
      validateTransaction(draft({ type: 'income' }), { account: account(), category: category() }),
    );
    expect(e.message).toBe("Food is an expense category and can't be used for income");
  });

  it('allows system categories (kind both) for either direction', () => {
    const unaccounted = category({ id: 'u', name: 'Unaccounted', kind: 'both', isSystem: true });
    expect(() =>
      validateTransaction(draft({ categoryId: 'u' }), {
        account: account(),
        category: unaccounted,
      }),
    ).not.toThrow();
    expect(() =>
      validateTransaction(draft({ type: 'income', categoryId: 'u' }), {
        account: account(),
        category: unaccounted,
      }),
    ).not.toThrow();
  });

  it('rejects an archived category for new transactions but keeps existing ones editable', () => {
    const archived = category({ archivedAt: '2026-12-01T00:00:00Z' });
    expect(
      errorOf(() => validateTransaction(draft(), { account: account(), category: archived }))
        .message,
    ).toBe('Food is archived');
    expect(() =>
      validateTransaction(draft({ amount: 1 }), {
        account: account(),
        category: archived,
        previous: draft(),
      }),
    ).not.toThrow();
  });

  it('rejects new transactions on a closed account, but existing ones stay editable', () => {
    const closed = account({ status: 'closed' });
    const e = errorOf(() =>
      validateTransaction(draft(), { account: closed, category: category() }),
    );
    expect(e).toMatchObject({
      field: 'accountId',
      message: 'HDFC is closed. Reopen it to add transactions.',
    });
    expect(() =>
      validateTransaction(draft({ amount: 1 }), {
        account: closed,
        category: category(),
        previous: draft(),
      }),
    ).not.toThrow();
  });

  it('rejects moving an existing transaction onto a closed account', () => {
    const closed = account({ id: 'axis', name: 'Axis', status: 'closed' });
    const e = errorOf(() =>
      validateTransaction(draft({ accountId: 'axis' }), {
        account: closed,
        category: category(),
        previous: draft(),
      }),
    );
    expect(e.field).toBe('accountId');
  });

  it("rejects a date before the account's opening date", () => {
    const e = errorOf(() =>
      validateTransaction(draft({ date: '2025-12-31' }), {
        account: account(),
        category: category(),
      }),
    );
    expect(e).toMatchObject({
      field: 'date',
      message: "The date is before HDFC's opening date (2026-01-01).",
    });
  });

  it('rejects a missing account', () => {
    expect(
      errorOf(() => validateTransaction(draft(), { account: undefined, category: category() }))
        .field,
    ).toBe('accountId');
  });

  describe('transfers', () => {
    const card = account({ id: 'card', name: 'HDFC Card' });
    const t = draft({ type: 'transfer', counterAccountId: 'card', categoryId: null });

    it('accepts a same-currency transfer between two accounts', () => {
      expect(() =>
        validateTransaction(t, { account: account(), counterAccount: card }),
      ).not.toThrow();
    });

    it('needs a destination that differs from the source', () => {
      expect(
        errorOf(() => validateTransaction({ ...t, counterAccountId: null }, { account: account() }))
          .field,
      ).toBe('counterAccountId');
      expect(
        errorOf(() =>
          validateTransaction(
            { ...t, counterAccountId: 'hdfc' },
            { account: account(), counterAccount: account() },
          ),
        ).message,
      ).toBe('Choose two different accounts');
    });

    it('needs the amount received for a cross-currency transfer', () => {
      const mashreq = account({ id: 'm', name: 'Mashreq', currency: 'AED' });
      const ctx = { account: account(), counterAccount: mashreq };
      const e = errorOf(() => validateTransaction({ ...t, counterAccountId: 'm' }, ctx));
      expect(e.message).toBe('Enter the amount received in AED');
      expect(e.field).toBe('counterAmount');
      expect(() =>
        validateTransaction({ ...t, counterAccountId: 'm', counterAmount: 0 }, ctx),
      ).toThrow(DomainError);
      expect(() =>
        validateTransaction({ ...t, counterAccountId: 'm', counterAmount: 1000_00 }, ctx),
      ).not.toThrow();
    });

    it('stores the received amount: same as sent unless the currencies differ', () => {
      expect(
        counterAmountFor({ type: 'transfer', amount: 500, counterAmount: 7 }, 'INR', 'INR'),
      ).toBe(500);
      expect(
        counterAmountFor({ type: 'transfer', amount: 500, counterAmount: 7 }, 'INR', 'AED'),
      ).toBe(7);
      expect(counterAmountFor({ type: 'expense', amount: 500 }, 'INR', undefined)).toBeNull();
    });

    it('rejects a closed or not-yet-opened destination', () => {
      expect(
        errorOf(() =>
          validateTransaction(t, {
            account: account(),
            counterAccount: { ...card, status: 'closed' },
          }),
        ).field,
      ).toBe('counterAccountId');
      expect(
        errorOf(() =>
          validateTransaction(t, {
            account: account(),
            counterAccount: { ...card, openingDate: '2026-12-11' },
          }),
        ).field,
      ).toBe('date');
    });
  });
});

describe('a spend in another currency', () => {
  const ctx = { account: account(), category: category() };

  it('accepts an original amount and currency', () => {
    expect(() =>
      validateTransaction(draft({ originalAmount: 20_00, originalCurrency: 'USD' }), ctx),
    ).not.toThrow();
  });

  it('needs both the original amount and its currency', () => {
    expect(errorOf(() => validateTransaction(draft({ originalAmount: 20_00 }), ctx)).field).toBe(
      'originalCurrency',
    );
    expect(errorOf(() => validateTransaction(draft({ originalCurrency: 'USD' }), ctx)).field).toBe(
      'originalAmount',
    );
  });

  it("rejects the account's own currency as the original", () => {
    expect(
      errorOf(() =>
        validateTransaction(draft({ originalAmount: 20_00, originalCurrency: 'INR' }), ctx),
      ).field,
    ).toBe('originalCurrency');
  });
});

describe('normalizeTxnDraft', () => {
  it('drops original amounts on transfers, received amounts otherwise, and stray estimates', () => {
    const transfer = normalizeTxnDraft(
      draft({
        type: 'transfer',
        originalAmount: 1,
        originalCurrency: 'USD',
        amountIsEstimate: true,
      }),
    );
    expect([transfer.originalAmount, transfer.originalCurrency, transfer.amountIsEstimate]).toEqual(
      [null, null, false],
    );
    expect(normalizeTxnDraft(draft({ counterAmount: 5 })).counterAmount).toBeNull();
    expect(normalizeTxnDraft(draft({ amountIsEstimate: true })).amountIsEstimate).toBe(false);
    expect(
      normalizeTxnDraft(
        draft({ originalAmount: 1, originalCurrency: 'USD', amountIsEstimate: true }),
      ).amountIsEstimate,
    ).toBe(true);
  });

  it('clears the category on transfers and the counter account otherwise', () => {
    expect(
      normalizeTxnDraft(draft({ type: 'transfer', counterAccountId: 'c' })).categoryId,
    ).toBeNull();
    expect(normalizeTxnDraft(draft({ counterAccountId: 'c' })).counterAccountId).toBeNull();
  });
});

describe('category rules', () => {
  it('requires a kind for a top-level category', () => {
    expect(errorOf(() => validateCategoryCreate({}, undefined)).field).toBe('kind');
    expect(validateCategoryCreate({ kind: 'income' }, undefined)).toBe('income');
  });

  it("gives a sub-category its parent's kind and allows only one level", () => {
    expect(validateCategoryCreate({ parentId: 'food' }, category())).toBe('expense');
    expect(
      errorOf(() => validateCategoryCreate({ parentId: 'r' }, category({ parentId: 'food' })))
        .field,
    ).toBe('parentId');
    expect(
      errorOf(() => validateCategoryCreate({ parentId: 'food', kind: 'income' }, category())).field,
    ).toBe('kind');
    expect(
      errorOf(() => validateCategoryCreate({ parentId: 'u' }, category({ isSystem: true }))).field,
    ).toBe('parentId');
  });

  it("doesn't allow renaming or archiving system categories", () => {
    const system = category({ name: 'Unaccounted', isSystem: true });
    expect(errorOf(() => validateCategoryUpdate(system, { name: 'X' })).code).toBe('CONFLICT');
    expect(errorOf(() => validateCategoryUpdate(system, { archived: true })).code).toBe('CONFLICT');
    expect(() =>
      validateCategoryUpdate(category(), { name: 'Eating out', archived: true }),
    ).not.toThrow();
  });
  it("lets a system category's icon and colour change (SPEC §6.2)", () => {
    const system = category({ name: 'Unaccounted', isSystem: true });
    expect(() => validateCategoryUpdate(system, { color: 'c3' })).not.toThrow();
  });

  it('gives a sub-category no colour of its own (v0.32)', () => {
    const sub = category({ id: 'fuel', name: 'Fuel', parentId: 'transport' });
    expect(errorOf(() => validateCategoryUpdate(sub, { color: 'c3' })).field).toBe('color');
    expect(() => validateCategoryUpdate(sub, { color: null })).not.toThrow();
    expect(
      errorOf(() => validateCategoryCreate({ parentId: 'food', color: 'c3' }, category())).field,
    ).toBe('color');
    expect(validateCategoryCreate({ kind: 'expense', color: 'c3' }, undefined)).toBe('expense');
  });

  it('reserves “Other” as a sub-category name, not a top-level one (v0.48)', () => {
    const e = errorOf(() =>
      validateCategoryCreate({ name: ' other ', parentId: 'food' }, category()),
    );
    expect(e).toEqual({
      code: 'VALIDATION_ERROR',
      message: '“Other” already means Food itself',
      field: 'name',
    });
    expect(validateCategoryCreate({ name: 'Other', kind: 'expense' }, undefined)).toBe('expense');
    expect(validateCategoryCreate({ name: 'Others', parentId: 'food' }, category())).toBe(
      'expense',
    );

    const sub = category({ id: 'fuel', name: 'Fuel', parentId: 'transport' });
    expect(
      errorOf(() => validateCategoryUpdate(sub, { name: 'OTHER' }, { name: 'Transport' })).message,
    ).toBe('“Other” already means Transport itself');
    expect(() => validateCategoryUpdate(category(), { name: 'Other' })).not.toThrow();
    // A sub-category called Other before v0.48 can still change case or be restyled.
    const old = category({ id: 'o', name: 'Other', parentId: 'transport' });
    expect(() => validateCategoryUpdate(old, { name: 'other' })).not.toThrow();
    expect(() => validateCategoryUpdate(old, { archived: true })).not.toThrow();
  });
});

describe('validateCategoryOrder (v0.48)', () => {
  const siblings = [
    category({ id: 'a' }),
    category({ id: 'b' }),
    category({ id: 'c' }),
    category({ id: 'gone', archivedAt: '2026-12-01T00:00:00.000Z' }),
    category({ id: 'sys', isSystem: true }),
  ];
  it('accepts exactly the active, non-system siblings in any order', () => {
    expect(() => validateCategoryOrder(['c', 'a', 'b'], siblings)).not.toThrow();
  });
  it('refuses a missing, extra, repeated, archived or system id', () => {
    for (const ids of [
      ['a', 'b'],
      ['a', 'b', 'c', 'd'],
      ['a', 'b', 'b'],
      ['a', 'b', 'c', 'gone'],
      ['a', 'b', 'c', 'sys'],
      ['a', 'b', 'c', 'c'],
    ]) {
      expect(errorOf(() => validateCategoryOrder(ids, siblings))).toEqual({
        code: 'CONFLICT',
        message: 'The categories changed. Reload and try again',
        field: 'ids',
      });
    }
  });
});

describe('validateAccountUpdate', () => {
  const a = { name: 'HDFC', type: 'bank', currency: 'INR', openingDate: '2026-01-01' } as const;
  it("doesn't allow a currency change once there are transactions", () => {
    expect(
      errorOf(() =>
        validateAccountUpdate(
          a,
          { currency: 'AED' },
          { transactionCount: 1, earliestTransactionDate: '2026-02-01' },
        ),
      ).code,
    ).toBe('CONFLICT');
    expect(() =>
      validateAccountUpdate(
        a,
        { currency: 'AED' },
        { transactionCount: 0, earliestTransactionDate: null },
      ),
    ).not.toThrow();
  });

  it("doesn't allow moving the opening date past an existing transaction", () => {
    expect(
      errorOf(() =>
        validateAccountUpdate(
          a,
          { openingDate: '2026-03-01' },
          { transactionCount: 1, earliestTransactionDate: '2026-02-01' },
        ),
      ).field,
    ).toBe('openingDate');
    expect(() =>
      validateAccountUpdate(
        a,
        { openingDate: '2026-02-01' },
        { transactionCount: 1, earliestTransactionDate: '2026-02-01' },
      ),
    ).not.toThrow();
  });

  it('keeps an Owed balance one while payments have parts on it', () => {
    const owed = { ...a, name: 'Ravi', type: 'lent' } as const;
    const usage = { transactionCount: 1, earliestTransactionDate: '2026-02-01' };
    const change = (type: 'bank' | 'lent', partCount: number) => () =>
      validateAccountUpdate(owed, { type }, { ...usage, partCount });
    expect(errorOf(change('bank', 1))).toMatchObject({ code: 'CONFLICT', field: 'type' });
    expect(change('lent', 1)).not.toThrow();
    expect(change('bank', 0)).not.toThrow();
  });
});

describe('validateAccountDigits (SPEC v0.24)', () => {
  const acc = (over: Partial<DigitAccount> = {}): DigitAccount => ({
    id: 'a',
    name: 'Mashreq Current',
    type: 'bank',
    institution: 'Mashreq',
    last4: '0301',
    cards: [{ last4: '3164', name: 'NEO BIZ' }],
    status: 'active',
    ...over,
  });
  const fails = (fn: () => void, field: string, message: string) => {
    try {
      fn();
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
      expect(e).toMatchObject({ field, message });
      return;
    }
    throw new Error('expected a DomainError');
  };

  it('allows cards on bank and credit card accounts only', () => {
    expect(() => validateAccountDigits(acc(), [])).not.toThrow();
    expect(() => validateAccountDigits(acc({ type: 'credit_card' }), [])).not.toThrow();
    expect(() => validateAccountDigits(acc({ type: 'wallet', cards: [] }), [])).not.toThrow();
    fails(
      () => validateAccountDigits(acc({ type: 'cash' }), []),
      'cards',
      "A cash account can't have cards: remove them first",
    );
  });

  it('refuses the same digits twice on one account', () => {
    fails(
      () => validateAccountDigits(acc({ last4: '3164' }), []),
      'cards',
      '·· 3164 is listed twice',
    );
    fails(
      () =>
        validateAccountDigits(
          acc({
            cards: [
              { last4: '2136', name: null },
              { last4: '2136', name: 'new' },
            ],
          }),
          [],
        ),
      'cards',
      '·· 2136 is listed twice',
    );
  });

  it('refuses digits on another active account of the same institution', () => {
    const other = acc({ id: 'b', name: 'Mashreq Business', last4: '3190', cards: [] });
    expect(() => validateAccountDigits(acc(), [other])).not.toThrow();
    fails(
      () => validateAccountDigits(acc(), [{ ...other, cards: [{ last4: '3164', name: null }] }]),
      'cards',
      '·· 3164 is already on Mashreq Business',
    );
    fails(
      () =>
        validateAccountDigits(acc({ institution: ' MASHREQ  ' }), [{ ...other, last4: '0301' }]),
      'last4',
      '·· 0301 is already on Mashreq Business',
    );
    // A closed card (v0.26) still matches older messages, so its digits still count.
    fails(
      () =>
        validateAccountDigits(acc(), [
          { ...other, cards: [{ last4: '3164', name: null, closed: true }] },
        ]),
      'cards',
      '·· 3164 is already on Mashreq Business',
    );
    fails(
      () =>
        validateAccountDigits(acc({ cards: [{ last4: '0301', name: null, closed: true }] }), []),
      'cards',
      '·· 0301 is listed twice',
    );
  });

  it('skips itself, closed accounts, other institutions and accounts without one', () => {
    const same = acc({ id: 'b', name: 'Twin' });
    expect(() => validateAccountDigits(acc(), [acc()])).not.toThrow();
    expect(() => validateAccountDigits(acc(), [{ ...same, status: 'closed' }])).not.toThrow();
    expect(() => validateAccountDigits(acc(), [{ ...same, institution: 'HDFC' }])).not.toThrow();
    expect(() =>
      validateAccountDigits(acc({ institution: null }), [{ ...same, institution: null }]),
    ).not.toThrow();
    expect(() => validateAccountDigits(acc({ status: 'closed' }), [same])).not.toThrow();
  });
});
