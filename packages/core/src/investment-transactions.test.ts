import { describe, expect, it } from 'vitest';
import { accountBalance } from './balance';
import { DIVIDEND_ID, STARTER_CATEGORIES } from './categories';
import { DomainError } from './errors';
import {
  addsOversell,
  formatQuantity,
  parseQuantity,
  quantityHeld,
  realizedBetween,
  tradeForTransaction,
} from './investment-transactions';
import type { TradeInput } from './investments';
import { monthSummary } from './summary';
import { computeTally, type TallyInput, type TallyTransaction } from './tally';
import { acct, txn } from './test-helpers';
import {
  normalizeTxnDraft,
  validateTransaction,
  type RuleAccount,
  type RuleFolio,
  type RuleInstrument,
  type TxnDraft,
} from './validate';

// Synthetic data only. Amounts in paise, quantities × 1000, prices × 10⁴.

let seq = 0;
const trade = (p: Partial<TradeInput> & Pick<TradeInput, 'kind' | 'date'>): TradeInput => ({
  id: `t${String(++seq).padStart(3, '0')}`,
  adjustmentKind: null,
  quantity: 10_000,
  price: null,
  amount: 1_000_00,
  charges: null,
  ...p,
});

describe('tradeForTransaction', () => {
  it('a buy: cost = amount − charges, price derived per unit', () => {
    expect(
      tradeForTransaction(
        { type: 'investment', amount: 1_020_00, quantity: 10_000, charges: 20_00 },
        'INR',
      ),
    ).toEqual({ kind: 'buy', quantity: 10_000, price: 100_0000, amount: 1_000_00, charges: 20_00 });
  });

  it('a fund buy with pending units has no quantity or price', () => {
    expect(
      tradeForTransaction(
        { type: 'investment', amount: 5_000_00, quantity: null, charges: null },
        'INR',
      ),
    ).toEqual({ kind: 'buy', quantity: null, price: null, amount: 5_000_00, charges: null });
  });

  it('a sell: proceeds = amount + charges', () => {
    expect(
      tradeForTransaction(
        { type: 'redemption', amount: 1_480_00, quantity: 10_000, charges: 20_00 },
        'INR',
      ),
    ).toEqual({
      kind: 'sell',
      quantity: 10_000,
      price: 150_0000,
      amount: 1_500_00,
      charges: 20_00,
    });
  });

  it('is null for other types', () => {
    expect(
      tradeForTransaction({ type: 'expense', amount: 1, quantity: null, charges: null }, 'INR'),
    ).toBeNull();
  });
});

describe('the oversell guard and booked profit', () => {
  const buy = trade({ kind: 'buy', date: '2026-01-10', quantity: 10_000, amount: 1_000_00 });
  const laterBuy = trade({ kind: 'buy', date: '2026-03-10', quantity: 10_000, amount: 2_000_00 });

  it('refuses a sell above the units held on its date', () => {
    const sell = trade({ kind: 'sell', date: '2026-02-01', quantity: 12_000, amount: 1_800_00 });
    // 20 units are held by March, but only 10 on 1 February.
    expect(addsOversell([buy, laterBuy], [buy, laterBuy, sell])).toBe(true);
    expect(addsOversell([buy], [buy, { ...sell, quantity: 10_000 }])).toBe(false);
  });

  it('refuses deleting or shrinking a buy a later sell needs', () => {
    const sell = trade({ kind: 'sell', date: '2026-02-01', quantity: 10_000, amount: 1_800_00 });
    expect(addsOversell([buy, sell], [sell])).toBe(true);
    expect(addsOversell([buy, sell], [{ ...buy, quantity: 5_000 }, sell])).toBe(true);
    expect(addsOversell([buy, sell], [{ ...buy, amount: 900_00 }, sell])).toBe(false);
  });

  it("doesn't block a change because of a problem that was already there", () => {
    const bad = trade({ kind: 'sell', date: '2026-01-05', quantity: 1_000, amount: 100_00 });
    expect(addsOversell([bad, buy], [bad, buy, laterBuy])).toBe(false);
  });

  it('counts units held at the end of a day, pending units not included', () => {
    const pending = trade({ kind: 'buy', date: '2026-01-20', quantity: null, amount: 500_00 });
    expect(quantityHeld([buy, pending, laterBuy], '2026-02-28')).toBe(10_000);
    expect(quantityHeld([buy, pending, laterBuy], '2026-03-10')).toBe(20_000);
  });

  it('books profit in the period of the sale, at the average cost', () => {
    // 20 units for ₹3,000 (₹150 each); 10 sold on 5 April for ₹1,800: ₹300 profit.
    const sell = trade({ kind: 'sell', date: '2026-04-05', quantity: 10_000, amount: 1_800_00 });
    const trades = [buy, laterBuy, sell];
    expect(realizedBetween(trades, '2026-04-01', '2026-04-30')).toBe(300_00);
    expect(realizedBetween(trades, '2026-03-01', '2026-03-31')).toBe(0);
  });
});

describe('quantities as text', () => {
  it('parses up to three decimals', () => {
    expect(parseQuantity('10')).toEqual({ ok: true, quantity: 10_000 });
    expect(parseQuantity(' 12.345 ')).toEqual({ ok: true, quantity: 12_345 });
    expect(parseQuantity('.5')).toEqual({ ok: true, quantity: 500 });
    expect(parseQuantity('1,000')).toEqual({ ok: true, quantity: 1_000_000 });
    expect(parseQuantity('1.2345')).toEqual({ ok: false, error: 'At most 3 decimals' });
    expect(parseQuantity('0')).toEqual({ ok: false, error: 'Enter a quantity above zero' });
    expect(parseQuantity('')).toEqual({ ok: false, error: 'Enter a quantity' });
    expect(parseQuantity('-3').ok).toBe(false);
  });

  it('formats without trailing zeros', () => {
    expect(formatQuantity(10_000)).toBe('10');
    expect(formatQuantity(12_500)).toBe('12.5');
    expect(formatQuantity(5)).toBe('0.005');
    expect(formatQuantity(-1_500)).toBe('-1.5');
  });
});

describe('balances and summaries', () => {
  it('an investment takes money out of the account, a redemption puts it back', () => {
    const txns = [
      txn({ type: 'investment', accountId: 'bank', amount: 10_000_00 }),
      txn({ type: 'redemption', accountId: 'bank', amount: 4_000_00 }),
    ];
    expect(accountBalance(acct('bank', 50_000_00), txns)).toBe(44_000_00);
  });

  it('neither counts as spending or income', () => {
    const txns = [
      txn({ type: 'investment', accountId: 'bank', amount: 10_000_00 }),
      txn({ type: 'redemption', accountId: 'bank', amount: 4_000_00 }),
      txn({ type: 'income', accountId: 'bank', amount: 50_00, categoryId: DIVIDEND_ID }),
    ];
    const [inr] = monthSummary(txns, [], '2026-12');
    expect(inr).toMatchObject({ income: 50_00, spending: 0, expenses: 0, refunds: 0 });
  });
});

describe('the tally', () => {
  const M = '2026-11';
  const categories = STARTER_CATEGORIES.map(({ id, name, parentId }) => ({ id, name, parentId }));
  const t = (
    p: Partial<TallyTransaction> & Pick<TallyTransaction, 'type' | 'accountId' | 'amount'>,
  ): TallyTransaction => ({
    status: 'confirmed',
    date: `${M}-10`,
    counterAccountId: null,
    counterAmount: null,
    categoryId: null,
    baseAmount: p.amount,
    counterBaseAmount: null,
    deletedAt: null,
    currency: 'INR',
    ...p,
  });
  const run = (over: Partial<TallyInput>) =>
    computeTally({
      month: M,
      baseCurrency: 'INR',
      accounts: [
        {
          id: 'bank',
          name: 'BANK',
          type: 'bank',
          currency: 'INR',
          openingBalance: 0,
          openingDate: '2026-01-01',
          status: 'active',
          closedOn: null,
        },
      ],
      transactions: [],
      categories,
      previousSnapshots: new Map([['bank', 100_000_00]]),
      snapshots: new Map([['bank', 84_000_00]]),
      closingRates: {},
      openingRates: {},
      previous: null,
      ...over,
    });

  it('counts investments and redemptions as net invested, so nothing is unaccounted', () => {
    const result = run({
      transactions: [
        t({ type: 'investment', accountId: 'bank', amount: 20_000_00 }),
        t({ type: 'redemption', accountId: 'bank', amount: 4_000_00 }),
      ],
    });
    expect(result.totals).toMatchObject({
      netInvested: 16_000_00,
      income: 0,
      countedExpense: 0,
      impliedOutflow: 16_000_00,
      unaccountedSpend: 0,
    });
    expect(result.accounts[0]).toMatchObject({ flowsBase: -16_000_00, unaccounted: 0 });
    expect(result.legacy.invested).toBe(16_000_00);
  });

  it('adds booked profit to realized passive income', () => {
    const result = run({
      snapshots: new Map([['bank', 100_050_00]]),
      transactions: [
        t({ type: 'income', accountId: 'bank', amount: 50_00, categoryId: DIVIDEND_ID }),
      ],
      bookedProfit: 300_00,
    });
    expect(result.legacy.realizedPassiveIncome).toBe(350_00);
    expect(result.totals.income).toBe(50_00);
  });
});

describe('validating an investment or redemption', () => {
  const account = (over: Partial<RuleAccount> = {}): RuleAccount => ({
    id: 'bank',
    name: 'Bank',
    status: 'active',
    currency: 'INR',
    openingDate: '2026-01-01',
    deletedAt: null,
    ...over,
  });
  const instrument = (over: Partial<RuleInstrument> = {}): RuleInstrument => ({
    id: 'alpha',
    name: 'Alpha Mills',
    type: 'equity',
    currency: 'INR',
    archivedAt: null,
    deletedAt: null,
    ...over,
  });
  const folio = (over: Partial<RuleFolio> = {}): RuleFolio => ({
    id: 'f1',
    instrumentId: 'alpha',
    platform: 'Broker',
    status: 'active',
    deletedAt: null,
    ...over,
  });
  const draft = (over: Partial<TxnDraft> = {}): TxnDraft =>
    normalizeTxnDraft({
      type: 'investment',
      date: '2026-12-10',
      accountId: 'bank',
      counterAccountId: null,
      categoryId: null,
      amount: 1_020_00,
      folioId: 'f1',
      instrumentId: 'alpha',
      quantity: 10_000,
      charges: 20_00,
      ...over,
    });
  const errorOf = (d: TxnDraft, ctx: Partial<Parameters<typeof validateTransaction>[1]> = {}) => {
    try {
      validateTransaction(d, {
        account: account(),
        instrument: instrument(),
        folio: folio(),
        ...ctx,
      });
    } catch (e) {
      if (e instanceof DomainError) return { message: e.message, field: e.field };
      throw e;
    }
    return null;
  };

  it('accepts a stock buy, a fund buy with pending units, and a sell', () => {
    expect(errorOf(draft())).toBeNull();
    expect(
      errorOf(draft({ quantity: null, charges: null }), { instrument: instrument({ type: 'mf' }) }),
    ).toBeNull();
    expect(errorOf(draft({ type: 'redemption' }))).toBeNull();
  });

  it('needs a folio, the quantity of a stock buy or any sell, and charges below a buy', () => {
    expect(errorOf(draft({ folioId: null }))).toEqual({
      message: 'Choose the holding',
      field: 'folioId',
    });
    expect(errorOf(draft({ quantity: null }))).toEqual({
      message: 'Enter the number of shares',
      field: 'quantity',
    });
    expect(
      errorOf(draft({ type: 'redemption', quantity: null }), {
        instrument: instrument({ type: 'mf' }),
      }),
    ).toEqual({ message: 'Enter the quantity sold', field: 'quantity' });
    expect(errorOf(draft({ charges: 1_020_00 }))).toEqual({
      message: 'Charges must be less than the amount',
      field: 'charges',
    });
  });

  it('refuses new money into an inactive folio, but allows selling from it', () => {
    const inactive = { folio: folio({ status: 'inactive' }) };
    expect(errorOf(draft(), inactive)).toEqual({
      message: 'Alpha Mills (Broker) is inactive: no new money goes into it',
      field: 'folioId',
    });
    expect(errorOf(draft({ type: 'redemption' }), inactive)).toBeNull();
    // An existing buy into it stays editable.
    expect(errorOf(draft(), { ...inactive, previous: draft() })).toBeNull();
  });

  it("needs an account in the instrument's currency", () => {
    expect(errorOf(draft(), { account: account({ currency: 'AED' }) })).toEqual({
      message: 'Alpha Mills is in INR: pay from an account in INR',
      field: 'accountId',
    });
  });

  it('normalises: no category or original amount; other types drop the trade fields', () => {
    expect(draft({ categoryId: 'food', originalAmount: 5, originalCurrency: 'USD' })).toMatchObject(
      { categoryId: null, originalAmount: null, originalCurrency: null, folioId: 'f1' },
    );
    expect(draft({ type: 'income', categoryId: DIVIDEND_ID })).toMatchObject({
      folioId: null,
      quantity: null,
      charges: null,
      instrumentId: 'alpha',
    });
    expect(draft({ type: 'expense', categoryId: 'food' })).toMatchObject({ instrumentId: null });
  });

  it('a dividend may name an instrument that exists', () => {
    const dividend = draft({ type: 'income', categoryId: DIVIDEND_ID });
    const category = {
      id: DIVIDEND_ID,
      name: 'Dividend',
      kind: 'income' as const,
      parentId: null,
      isSystem: false,
      archivedAt: null,
      deletedAt: null,
    };
    expect(errorOf(dividend, { category })).toBeNull();
    expect(errorOf(dividend, { category, instrument: undefined })).toEqual({
      message: 'Instrument not found',
      field: 'instrumentId',
    });
  });
});
