/**
 * Owed (SPEC §6.2 *Owed*, v0.63, Phase 15): a payment of which a part is someone else's.
 *
 * Two shapes of the same thing:
 * - **As entered**, what the app and the API's answers use: one `expense` or `income` with the
 *   whole amount and a `part`, the amount someone owes (expense) or paid back (income).
 * - **As stored**, what balances, spending and the tally add up (`storedRows`): the payment and
 *   one linked entry on the Owed balance (`partOfId`).
 *   - expense: the expense, and a linked `refund` of the part into the balance;
 *   - income: a `transfer` of the whole amount from the balance to the account, and the rest as a
 *     linked `income` into the balance.
 *
 * Every function here is pure; `storedRows` and `enteredRow` are each other's inverse.
 * In the main bundle: import only types from schemas.ts (Zod stays out of the web app).
 */
import { validationError } from './errors';
import { divRound } from './fx';
import type { Account, NewOwed, Transaction, TransactionPart } from './schemas';

/** The currency a part is in: the one the payment was made in (AED on a rupee card is AED). */
export const partCurrency = (
  t: Pick<Transaction, 'currency'> & Partial<Pick<Transaction, 'originalCurrency'>>,
): string => t.originalCurrency ?? t.currency;

/** The whole payment in the part's currency. */
export const partTotal = (
  t: Pick<Transaction, 'amount'> & Partial<Pick<Transaction, 'originalAmount'>>,
): number => t.originalAmount ?? t.amount;

/**
 * The part in the base currency: the payment's own base amount × part ÷ total, so a part that is
 * the whole payment leaves exactly 0. Null while the payment has no base amount.
 */
export function partBaseAmount(
  baseAmount: number | null,
  part: number,
  total: number,
): number | null {
  if (baseAmount === null) return null;
  if (total <= 0) throw new RangeError('The payment must be more than zero');
  return Number(divRound(BigInt(baseAmount) * BigInt(part), BigInt(total)));
}

export interface OwnAmount {
  /** What is the owner's expense or income, in `currency`. */
  amount: number;
  currency: string;
  baseAmount: number | null;
}

type OwnRow = Pick<Transaction, 'amount' | 'currency' | 'baseAmount' | 'part'> &
  Partial<Pick<Transaction, 'originalAmount'>>;

/**
 * The owner's share of a payment as entered: everything without a part (then in the account's
 * currency), else the payment less the part, in the part's currency.
 */
export function ownAmount(t: OwnRow): OwnAmount {
  const { part } = t;
  if (!part) return { amount: t.amount, currency: t.currency, baseAmount: t.baseAmount };
  return {
    amount: partTotal(t) - part.amount,
    currency: part.currency,
    baseAmount:
      t.baseAmount === null || part.baseAmount === null ? null : t.baseAmount - part.baseAmount,
  };
}

/** What the linked entry copies from its payment. Its amounts, account and note are its own. */
const linkedFields = (t: Transaction) => ({
  date: t.date,
  status: t.status,
  source: t.source,
  categoryId: t.categoryId,
  merchant: t.merchant,
  labels: t.labels,
  createdAt: t.createdAt,
  updatedAt: t.updatedAt,
  deletedAt: t.deletedAt,
});

const NOTHING_ELSE = {
  counterAccountId: null,
  counterAmount: null,
  counterBaseAmount: null,
  refNo: null,
  location: null,
  occurredAt: null,
  utcOffset: null,
  latitude: null,
  longitude: null,
  originalAmount: null,
  originalCurrency: null,
  amountIsEstimate: false,
  fxRate: null,
  isAdjustment: false,
  instrumentId: null,
  folioId: null,
  quantity: null,
  charges: null,
  part: null,
} as const;

/**
 * The ledger's rows of a payment as entered: itself, or the payment and its linked entry. The
 * payment keeps its own rate (`baseRate`) and estimate flag in both shapes.
 */
export function storedRows(t: Transaction): [Transaction] | [Transaction, Transaction] {
  const { part } = t;
  if (!part) return [t];
  const linked = {
    ...NOTHING_ELSE,
    ...linkedFields(t),
    id: part.id,
    partOfId: t.id,
    accountId: part.accountId,
    currency: part.currency,
    baseRate: part.currency === t.currency ? t.baseRate : null,
  };
  if (t.type === 'income') {
    const own = ownAmount(t);
    return [
      {
        ...t,
        type: 'transfer',
        accountId: part.accountId,
        currency: part.currency,
        amount: partTotal(t),
        counterAccountId: t.accountId,
        counterAmount: t.amount,
        counterBaseAmount: t.baseAmount,
        categoryId: null,
        originalAmount: null,
        originalCurrency: null,
        part: null,
      },
      { ...linked, type: 'income', amount: own.amount, baseAmount: own.baseAmount, note: null },
    ];
  }
  return [
    { ...t, part: null },
    {
      ...linked,
      type: 'refund',
      amount: part.amount,
      baseAmount: part.baseAmount,
      note: part.note,
    },
  ];
}

/**
 * The payment as entered, from its stored row and its live linked entry (null: it has none).
 * `counterCurrency` is the currency of the stored transfer's destination, which its row doesn't
 * hold; only a payment received needs it.
 */
export function enteredRow(
  main: Transaction,
  linked: Pick<
    Transaction,
    'id' | 'accountId' | 'currency' | 'amount' | 'baseAmount' | 'note' | 'categoryId'
  > | null,
  counterCurrency?: string | null,
): Transaction {
  if (!linked) return { ...main, part: null };
  const partOf = (amount: number, baseAmount: number | null, note: string | null) =>
    ({
      id: linked.id,
      accountId: linked.accountId,
      amount,
      currency: linked.currency,
      baseAmount,
      note,
    }) satisfies TransactionPart;
  if (main.type !== 'transfer') {
    return { ...main, part: partOf(linked.amount, linked.baseAmount, linked.note) };
  }
  const currency = counterCurrency ?? main.currency;
  const foreign = currency !== main.currency;
  const baseAmount = main.counterBaseAmount;
  return {
    ...main,
    type: 'income',
    accountId: main.counterAccountId!,
    currency,
    amount: main.counterAmount ?? main.amount,
    counterAccountId: null,
    counterAmount: null,
    counterBaseAmount: null,
    baseAmount,
    categoryId: linked.categoryId,
    originalAmount: foreign ? main.amount : null,
    originalCurrency: foreign ? main.currency : null,
    part: partOf(
      main.amount - linked.amount,
      baseAmount === null || linked.baseAmount === null ? null : baseAmount - linked.baseAmount,
      null,
    ),
  };
}

// ---------- Rules ----------

export type OwedAccount = Pick<
  Account,
  'id' | 'name' | 'type' | 'status' | 'currency' | 'openingDate' | 'openingBalance' | 'deletedAt'
>;

/** A payment that can have a part, after merging an edit into it. */
export type PartPayment = Pick<
  Transaction,
  'type' | 'date' | 'accountId' | 'amount' | 'currency' | 'originalAmount' | 'originalCurrency'
> & { instrumentId?: string | null; isAdjustment?: boolean };

/** The first day of a date's month: where an Owed balance made from a form starts. */
export const owedStart = (date: string): string => `${date.slice(0, 7)}-01`;

/**
 * The open balance a new name stands for (SPEC v0.64): the same name, trimmed and in any case, in
 * the same currency. Undefined: the name is new.
 */
export function owedNamed<
  T extends Pick<Account, 'name' | 'type' | 'status' | 'currency' | 'deletedAt'>,
>(accounts: readonly T[], wanted: Pick<NewOwed, 'name' | 'currency'>): T | undefined {
  const key = (name: string) => name.trim().toLowerCase();
  return accounts.find(
    (a) =>
      a.type === 'lent' &&
      a.status === 'active' &&
      a.deletedAt === null &&
      a.currency === wanted.currency &&
      key(a.name) === key(wanted.name),
  );
}

/**
 * An Owed balance that started at 0 can start earlier without changing any figure, so an entry
 * dated before its start moves it (SPEC §6.2): the account with its new opening date, or the same
 * account. One with an opening balance keeps its date.
 */
export function withMovedStart<
  T extends Pick<Account, 'type' | 'openingDate'> & { openingBalance?: number },
>(account: T, date: string): T {
  if (account.type !== 'lent' || account.openingBalance !== 0 || date >= account.openingDate) {
    return account;
  }
  return { ...account, openingDate: owedStart(date) };
}

/**
 * The rules of a part (SPEC §6.2 *Owed*). `account` is its Owed balance, `previousAccountId` the
 * one before an edit (a closed balance stays usable there).
 */
export function validatePart(
  payment: PartPayment,
  part: Pick<TransactionPart, 'accountId' | 'amount'>,
  account: OwedAccount | undefined,
  previousAccountId?: string | null,
): void {
  const income = payment.type === 'income';
  if (payment.type !== 'expense' && !income) {
    throw validationError('Only an expense or income can have an owed part', 'part');
  }
  if (payment.isAdjustment) {
    throw validationError("An adjustment can't have an owed part", 'part');
  }
  if (payment.instrumentId) {
    throw validationError("A dividend can't have an owed part", 'part');
  }
  if (!account || account.deletedAt !== null) {
    throw validationError(
      income ? 'Choose who paid you back' : 'Choose who owes you',
      'part.accountId',
    );
  }
  if (account.type !== 'lent') {
    throw validationError(`${account.name} isn't an Owed balance`, 'part.accountId');
  }
  if (account.id === payment.accountId) {
    throw validationError(
      'Choose another person: this one is the account paid from',
      'part.accountId',
    );
  }
  if (account.status === 'closed' && account.id !== previousAccountId) {
    throw validationError(
      `${account.name} is closed. Reopen it to add transactions.`,
      'part.accountId',
    );
  }
  const currency = partCurrency(payment);
  if (account.currency !== currency) {
    throw validationError(
      `${account.name}'s balance is in ${account.currency}, and this payment is in ${currency}`,
      'part.accountId',
    );
  }
  if (payment.date < withMovedStart(account, payment.date).openingDate) {
    throw validationError(
      `The date is before ${account.name}'s opening date (${account.openingDate}).`,
      'date',
    );
  }
  const total = partTotal(payment);
  if (!Number.isSafeInteger(part.amount) || part.amount <= 0) {
    throw validationError('Enter an amount above zero', 'part.amount');
  }
  if (part.amount > total) {
    throw validationError("The part can't be more than the payment", 'part.amount');
  }
  if (income && part.amount === total) {
    throw validationError(
      'All of it pays you back: record a transfer from their balance',
      'part.amount',
    );
  }
}

// ---------- Balances in words ----------

export type OwedState = 'owes_you' | 'you_owe' | 'settled';

export const owedState = (balance: number): OwedState =>
  balance > 0 ? 'owes_you' : balance < 0 ? 'you_owe' : 'settled';

/** "Owes you", "You owe" or "Settled", shown before the amount without its sign. */
export const OWED_WORDS: Record<OwedState, string> = {
  owes_you: 'Owes you',
  you_owe: 'You owe',
  settled: 'Settled',
};
