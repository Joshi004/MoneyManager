import { describe, expect, it } from 'vitest';
import {
  STARTER_CATEGORIES,
  UNACCOUNTED_ID,
  VALUE_CHANGE_ID,
  UNCATEGORIZED_ID,
} from './categories';
import { newId } from './ids';
import {
  AccountCreateSchema,
  AccountUpdateSchema,
  IdSchema,
  MonthRatesSchema,
  MonthUnlockSchema,
  TransactionCreateSchema,
  TransactionQuerySchema,
} from './schemas';

describe('schemas', () => {
  it('leaves the opening balance out of a partial account update', () => {
    expect(AccountUpdateSchema.parse({ name: 'HDFC Savings' })).toEqual({ name: 'HDFC Savings' });
    expect(AccountUpdateSchema.parse({ openingBalance: 0 })).toEqual({ openingBalance: 0 });
  });

  it('validates month inputs', () => {
    expect(MonthUnlockSchema.safeParse({ reason: '  ' }).success).toBe(false);
    expect(MonthUnlockSchema.parse({ reason: ' Forgot a spend ' }).reason).toBe('Forgot a spend');
    expect(
      MonthRatesSchema.safeParse({ rates: [{ currency: 'aed', closingRate: 0 }] }).success,
    ).toBe(false);
    expect(MonthRatesSchema.parse({ rates: [{ currency: 'aed' }] }).rates[0]!.currency).toBe('AED');
  });

  it('fills defaults on a transaction', () => {
    const parsed = TransactionCreateSchema.parse({
      date: '2026-12-17',
      type: 'expense',
      accountId: newId(),
      amount: 45000,
      categoryId: newId(),
      merchant: '  ',
    });
    expect(parsed.status).toBe('confirmed');
    expect(parsed.source).toBe('manual');
    expect(parsed.merchant).toBeNull();
  });

  it('rejects float amounts and non-positive amounts', () => {
    const base = { date: '2026-12-17', type: 'expense', accountId: newId() };
    expect(TransactionCreateSchema.safeParse({ ...base, amount: 450.5 }).success).toBe(false);
    expect(TransactionCreateSchema.safeParse({ ...base, amount: 0 }).success).toBe(false);
    expect(TransactionCreateSchema.safeParse({ ...base, amount: -1 }).success).toBe(false);
  });

  it('normalises account input', () => {
    const parsed = AccountCreateSchema.parse({
      name: ' HDFC ',
      type: 'bank',
      currency: 'inr',
      last4: '',
      openingDate: '2026-12-01',
    });
    expect(parsed).toMatchObject({
      name: 'HDFC',
      currency: 'INR',
      last4: null,
      openingBalance: 0,
      institution: null,
    });
    expect(AccountCreateSchema.safeParse({ ...parsed, last4: '12a4' }).success).toBe(false);
    expect(AccountCreateSchema.safeParse({ ...parsed, currency: 'RUPEE' }).success).toBe(false);
  });

  it('reads cards and the names on an account (SPEC v0.24)', () => {
    const base = { name: 'Mashreq', type: 'bank', currency: 'AED', openingDate: '2026-12-01' };
    expect(AccountCreateSchema.parse(base)).toMatchObject({ cards: [], holderNames: [] });
    expect(
      AccountCreateSchema.parse({
        ...base,
        cards: [
          { last4: ' 3164 ', name: ' NEO BIZ ' },
          { last4: '2136', name: '' },
        ],
        holderNames: [' A Owner '],
      }),
    ).toMatchObject({
      cards: [
        { last4: '3164', name: 'NEO BIZ' },
        { last4: '2136', name: null },
      ],
      holderNames: ['A Owner'],
    });
    const bad = (over: object) => AccountCreateSchema.safeParse({ ...base, ...over }).success;
    expect(bad({ cards: [{ last4: '316' }] })).toBe(false);
    expect(bad({ cards: [{ last4: '3164', name: 'x'.repeat(41) }] })).toBe(false);
    expect(bad({ cards: Array.from({ length: 11 }, () => ({ last4: '1111' })) })).toBe(false);
    expect(bad({ holderNames: [' '] })).toBe(false);
    expect(bad({ holderNames: ['a', 'b', 'c', 'd', 'e', 'f'] })).toBe(false);
    // A closed card (v0.26) keeps its flag; without one the card is open.
    expect(
      AccountCreateSchema.parse({ ...base, cards: [{ last4: '3164', closed: true }] }).cards,
    ).toEqual([{ last4: '3164', name: null, closed: true }]);
    expect(bad({ cards: [{ last4: '3164', closed: 'yes' }] })).toBe(false);
    // A partial update leaves both lists out unless they're given.
    expect(AccountUpdateSchema.parse({ name: 'X' })).toEqual({ name: 'X' });
    expect(AccountUpdateSchema.parse({ cards: [] })).toEqual({ cards: [] });
  });

  it('coerces the query limit', () => {
    expect(TransactionQuerySchema.parse({ month: '2026-12', limit: '10' }).limit).toBe(10);
    expect(TransactionQuerySchema.safeParse({ month: '2026-13' }).success).toBe(false);
  });

  it('generates UUIDv7 ids', () => {
    const id = newId();
    expect(IdSchema.safeParse(id).success).toBe(true);
    expect(id[14]).toBe('7');
  });
});

describe('starter categories', () => {
  it('have valid, unique ids and include the system categories', () => {
    const ids = STARTER_CATEGORIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(IdSchema.safeParse(id).success).toBe(true);
    const system = STARTER_CATEGORIES.filter((c) => c.isSystem).map((c) => [c.id, c.name, c.kind]);
    expect(system).toEqual([
      [UNCATEGORIZED_ID, 'Uncategorized', 'both'],
      [UNACCOUNTED_ID, 'Unaccounted', 'both'],
      [VALUE_CHANGE_ID, 'Value change', 'both'],
    ]);
  });

  it('sub-categories point at a top-level parent of the same kind', () => {
    const byId = new Map(STARTER_CATEGORIES.map((c) => [c.id, c]));
    for (const c of STARTER_CATEGORIES.filter((x) => x.parentId)) {
      const parent = byId.get(c.parentId!);
      expect(parent?.parentId).toBeNull();
      expect(parent?.kind).toBe(c.kind);
    }
    expect(STARTER_CATEGORIES.some((c) => c.name === 'Food' && c.kind === 'expense')).toBe(true);
    expect(STARTER_CATEGORIES.some((c) => c.name === 'Salary' && c.kind === 'income')).toBe(true);
  });
});
