import { describe, expect, it } from 'vitest';
import { transactionEffect } from './balance';
import {
  enteredRow,
  ownAmount,
  owedNamed,
  owedStart,
  owedState,
  partBaseAmount,
  storedRows,
  validatePart,
  withMovedStart,
  type OwedAccount,
} from './owed';
import type { Transaction, TransactionPart } from './schemas';
import { ledgerTotals } from './summary';

const txn = (fields: Partial<Transaction> = {}): Transaction => ({
  id: 'pay',
  date: '2026-12-10',
  type: 'expense',
  status: 'confirmed',
  source: 'manual',
  accountId: 'bank',
  currency: 'AED',
  amount: 300_00,
  counterAccountId: null,
  counterAmount: null,
  categoryId: 'food',
  merchant: 'Diner',
  note: 'Team lunch',
  refNo: 'REF1',
  location: null,
  occurredAt: null,
  utcOffset: null,
  latitude: null,
  longitude: null,
  originalAmount: null,
  originalCurrency: null,
  amountIsEstimate: false,
  baseAmount: 7_500_01,
  counterBaseAmount: null,
  baseRate: 250_000_333_333,
  fxRate: null,
  isAdjustment: false,
  instrumentId: null,
  folioId: null,
  quantity: null,
  charges: null,
  labels: [{ id: 'trip', name: 'Trip' }],
  part: null,
  partOfId: null,
  createdAt: '2026-12-10T08:00:00.000Z',
  updatedAt: '2026-12-10T08:00:00.000Z',
  deletedAt: null,
  ...fields,
});

const part = (fields: Partial<TransactionPart> = {}): TransactionPart => ({
  id: 'link',
  accountId: 'owed',
  amount: 200_00,
  currency: 'AED',
  baseAmount: 5_000_01,
  note: 'Their share',
  ...fields,
});

/** The bank's and the balance's movement, and the spending and income, from the stored rows. */
function figures(t: Transaction) {
  const rows = storedRows(t);
  const sum = (f: (r: Transaction) => number) => rows.reduce((n, r) => n + f(r), 0);
  return {
    bank: sum((r) => transactionEffect(r, 'bank')),
    owed: sum((r) => transactionEffect(r, 'owed')),
    spent: sum((r) =>
      r.type === 'expense' ? r.baseAmount! : r.type === 'refund' ? -r.baseAmount! : 0,
    ),
    income: sum((r) => (r.type === 'income' ? r.baseAmount! : 0)),
  };
}

/** Back from the database: the payment's row, its linked entry and the account's currency. */
function roundTrip(t: Transaction): Transaction {
  const [main, linked] = storedRows(t);
  return enteredRow(main, linked ?? null, t.currency);
}

describe('partBaseAmount', () => {
  it('gives the whole base amount for the whole payment, and rounds half away from zero', () => {
    expect(partBaseAmount(7_500_01, 300_00, 300_00)).toBe(7_500_01);
    expect(partBaseAmount(100, 1, 3)).toBe(33);
    expect(partBaseAmount(101, 1, 2)).toBe(51);
    expect(partBaseAmount(null, 1, 2)).toBeNull();
  });

  it('is exact beyond the range of a double', () => {
    expect(partBaseAmount(9_000_000_000_000_00, 1_999_999_99, 2_000_000_00)).toBe(
      Number((900_000_000_000_000n * 199_999_999n + 100_000_000n) / 200_000_000n),
    );
  });
});

describe('an expense somebody owes a part of', () => {
  const shared = txn({ part: part() });

  it('is stored as the whole expense and a linked refund into their balance', () => {
    const [main, linked] = storedRows(shared);
    expect(main).toEqual({ ...shared, part: null });
    expect(linked).toMatchObject({
      id: 'link',
      partOfId: 'pay',
      type: 'refund',
      accountId: 'owed',
      amount: 200_00,
      currency: 'AED',
      baseAmount: 5_000_01,
      date: '2026-12-10',
      categoryId: 'food',
      merchant: 'Diner',
      labels: shared.labels,
      note: 'Their share',
      refNo: null,
    });
  });

  it('takes the whole amount from the bank and leaves only the own share as spending', () => {
    expect(figures(shared)).toEqual({ bank: -300_00, owed: 200_00, spent: 2_500_00, income: 0 });
    expect(ownAmount(shared)).toEqual({ amount: 100_00, currency: 'AED', baseAmount: 2_500_00 });
  });

  it('leaves exactly 0 when all of it is owed, on a rupee card too', () => {
    const base = 2_519_04;
    const card = txn({
      currency: 'INR',
      amount: base,
      baseAmount: base,
      baseRate: null,
      originalAmount: 100_00,
      originalCurrency: 'AED',
      amountIsEstimate: true,
      part: part({ amount: 100_00, baseAmount: partBaseAmount(base, 100_00, 100_00) }),
    });
    expect(figures(card)).toEqual({ bank: -base, owed: 100_00, spent: 0, income: 0 });
    expect(ownAmount(card)).toEqual({ amount: 0, currency: 'AED', baseAmount: 0 });
    expect(roundTrip(card)).toEqual(card);
  });

  it('comes back as it was entered', () => {
    expect(roundTrip(shared)).toEqual(shared);
    expect(roundTrip(txn())).toEqual(txn());
  });
});

describe('a payment received that pays back a part', () => {
  const salary = txn({
    type: 'income',
    amount: 10_000_00,
    baseAmount: 250_000_00,
    categoryId: 'salary',
    part: part({ amount: 420_00, baseAmount: 10_500_00, note: null }),
  });

  it('is stored as a transfer from their balance with the rest as linked income', () => {
    const [main, linked] = storedRows(salary);
    expect(main).toMatchObject({
      id: 'pay',
      type: 'transfer',
      accountId: 'owed',
      counterAccountId: 'bank',
      amount: 10_000_00,
      counterAmount: 10_000_00,
      categoryId: null,
      refNo: 'REF1',
    });
    expect(linked).toMatchObject({
      id: 'link',
      partOfId: 'pay',
      type: 'income',
      accountId: 'owed',
      amount: 9_580_00,
      baseAmount: 239_500_00,
      categoryId: 'salary',
    });
  });

  it('gives the bank everything, lowers the balance by the part and counts the rest as income', () => {
    expect(figures(salary)).toEqual({
      bank: 10_000_00,
      owed: -420_00,
      spent: 0,
      income: 239_500_00,
    });
  });

  it('comes back as the income it was entered as', () => {
    expect(roundTrip(salary)).toEqual(salary);
  });

  it('works when it arrives in another currency than it was paid in', () => {
    const abroad = txn({
      type: 'income',
      currency: 'INR',
      amount: 12_500_00,
      baseAmount: 12_500_00,
      baseRate: null,
      originalAmount: 500_00,
      originalCurrency: 'AED',
      part: part({
        amount: 420_00,
        baseAmount: partBaseAmount(12_500_00, 420_00, 500_00),
        note: null,
      }),
    });
    expect(figures(abroad)).toEqual({ bank: 12_500_00, owed: -420_00, spent: 0, income: 2_000_00 });
    expect(roundTrip(abroad)).toEqual(abroad);
  });
});

describe('ledgerTotals', () => {
  it("counts the owner's share, and nothing for a linked entry", () => {
    const shared = txn({ part: part() });
    const [, linked] = storedRows(shared);
    expect(ledgerTotals([shared, linked!], 'INR')).toEqual({
      spent: 2_500_00,
      income: 0,
      unconverted: 0,
    });
    const income = txn({
      type: 'income',
      amount: 1_000_00,
      baseAmount: 25_000_00,
      part: part({ amount: 400_00, baseAmount: 10_000_00 }),
    });
    expect(ledgerTotals([income], 'INR').income).toBe(15_000_00);
    expect(ledgerTotals([{ ...shared, baseAmount: null }], 'INR').unconverted).toBe(1);
  });
});

describe('owedNamed', () => {
  const ravi = {
    name: 'Ravi',
    type: 'lent' as const,
    status: 'active' as const,
    currency: 'INR',
    deletedAt: null,
  };

  it('finds an open balance by its name in any case, in that currency', () => {
    const accounts = [{ ...ravi, currency: 'AED' }, ravi];
    expect(owedNamed(accounts, { name: ' ravi ', currency: 'INR' })).toBe(ravi);
    expect(owedNamed(accounts, { name: 'Ravi K', currency: 'INR' })).toBeUndefined();
    expect(owedNamed(accounts, { name: 'Ravi', currency: 'USD' })).toBeUndefined();
  });

  it('skips closed and deleted balances and other accounts', () => {
    const wanted = { name: 'Ravi', currency: 'INR' };
    expect(owedNamed([{ ...ravi, status: 'closed' }], wanted)).toBeUndefined();
    expect(owedNamed([{ ...ravi, deletedAt: 'x' }], wanted)).toBeUndefined();
    expect(owedNamed([{ ...ravi, type: 'bank' as const }], wanted)).toBeUndefined();
  });
});

describe('withMovedStart', () => {
  const owed = { type: 'lent' as const, openingDate: '2026-12-01', openingBalance: 0 };

  it('moves the start of a balance that opened at 0 to the first of an earlier month', () => {
    expect(owedStart('2026-10-17')).toBe('2026-10-01');
    expect(withMovedStart(owed, '2026-10-17').openingDate).toBe('2026-10-01');
    expect(withMovedStart(owed, '2026-12-05')).toBe(owed);
  });

  it('keeps the start of a balance with an opening amount, and of other accounts', () => {
    const opened = { ...owed, openingBalance: 5_00 };
    expect(withMovedStart(opened, '2026-10-17')).toBe(opened);
    const bank = { ...owed, type: 'bank' as const };
    expect(withMovedStart(bank, '2026-10-17')).toBe(bank);
  });
});

describe('validatePart', () => {
  const owed: OwedAccount = {
    id: 'owed',
    name: 'Test Co',
    type: 'lent',
    status: 'active',
    currency: 'AED',
    openingDate: '2026-12-01',
    openingBalance: 0,
    deletedAt: null,
  };
  const check = (
    payment: Partial<Transaction> = {},
    amount = 200_00,
    account: Partial<OwedAccount> | null = {},
    previous?: string,
  ) => {
    const who = account && { ...owed, ...account };
    return () =>
      validatePart(txn(payment), { accountId: who?.id ?? 'x', amount }, who ?? undefined, previous);
  };

  it('accepts a part up to the whole expense, in the currency paid', () => {
    expect(check()).not.toThrow();
    expect(check({}, 300_00)).not.toThrow();
    expect(
      check({ currency: 'INR', amount: 7_500_00, originalAmount: 300_00, originalCurrency: 'AED' }),
    ).not.toThrow();
    expect(check({ date: '2026-08-04' })).not.toThrow();
  });

  it('refuses more than the payment, and nothing', () => {
    expect(check({}, 300_01)).toThrow(/more than the payment/);
    expect(check({}, 0)).toThrow(/above zero/);
  });

  it('refuses a payment received that is all paid back: that is a transfer', () => {
    expect(check({ type: 'income' }, 299_99)).not.toThrow();
    expect(check({ type: 'income' }, 300_00)).toThrow(/transfer/);
  });

  it('refuses other types, adjustments and dividends', () => {
    for (const type of ['transfer', 'refund', 'investment', 'redemption'] as const) {
      expect(check({ type })).toThrow(/expense or income/);
    }
    expect(check({ isAdjustment: true })).toThrow(/adjustment/);
    expect(check({ type: 'income', instrumentId: 'fund' })).toThrow(/dividend/);
  });

  it('refuses a wrong balance', () => {
    expect(check({}, 1, null)).toThrow(/Choose who owes you/);
    expect(check({}, 1, { deletedAt: 'x' })).toThrow(/Choose who/);
    expect(check({}, 1, { type: 'bank' })).toThrow(/isn't an Owed balance/);
    expect(check({}, 1, { id: 'bank' })).toThrow(/paid from/);
    expect(check({}, 1, { currency: 'INR' })).toThrow(/is in INR/);
    expect(check({}, 1, { status: 'closed' })).toThrow(/closed/);
    expect(check({}, 1, { status: 'closed' }, 'owed')).not.toThrow();
    expect(check({ date: '2026-08-04' }, 1, { openingBalance: 5 })).toThrow(/opening date/);
  });
});

it('owedState names the sides', () => {
  expect([5, -5, 0].map(owedState)).toEqual(['owes_you', 'you_owe', 'settled']);
});
