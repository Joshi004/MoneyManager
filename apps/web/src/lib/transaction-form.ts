/**
 * Pure helpers of the Add and Edit form (UX_PLAN U7): its state, where that state starts (a
 * saved transaction, an Inbox draft, the URL) and the currency switch. Tested without a browser.
 */
import {
  formatQuantity,
  isValidDate,
  todayLocal,
  toDecimalString,
  TXN_TYPES,
  type Account,
  type Category,
  type InboxDraft,
  type Transaction,
  type TxnType,
} from '@mm/core';
import type { LastAccountKind } from '@/data';
import { categoryPath } from './categories';
import { dayLabel } from './dates';
import { TXN_TYPE_LABEL } from './labels';

export interface FormState {
  type: TxnType;
  accountId: string;
  counterAccountId: string;
  /** In the account's currency: what was paid, or for a foreign spend what was charged. */
  amount: string;
  /** Cross-currency transfers: the amount received, in the destination's currency. */
  counterAmount: string;
  categoryId: string | null;
  date: string;
  merchant: string;
  note: string;
  /**
   * The currency on the amount's chip when it isn't the account's: a spend in another currency
   * on the same account (SPEC §6.3, v0.36). Empty: the account's own currency.
   */
  originalCurrency: string;
  /** A foreign spend: the amount in `originalCurrency` (the large amount). */
  originalAmount: string;
  /**
   * A foreign spend's account amount. `estimate`: the original amount × the day's rate.
   * `actual`: the owner entered the actual charge.
   */
  amountMode: 'estimate' | 'actual';
  /**
   * The rate the owner entered to value the foreign side in the base currency ("1 AED = x INR"),
   * for the currency in `baseRateFor`. Empty: the transaction's own rate, else the current one.
   */
  baseRate: string;
  baseRateFor: string;
  /** The rate input is open (the owner chose "Change rate"). */
  editRate: boolean;
  labelIds: string[];
  /** Investments and redemptions: the folio, the quantity (text) and the charges (text). */
  folioId: string;
  quantity: string;
  charges: string;
  /** A dividend's instrument (optional). */
  instrumentId: string;
}

type FormAccount = Pick<Account, 'id' | 'type' | 'currency'>;

/** Which remembered account a type starts with (SPEC §6.2, v0.36); trades use the last one. */
export function lastAccountKind(type: TxnType): LastAccountKind | undefined {
  if (type === 'expense' || type === 'refund') return 'expense';
  if (type === 'income' || type === 'transfer') return type;
  return undefined;
}

/** The account a new transaction starts with: the one asked for, the last used, else a usual one. */
export function defaultAccountId(active: readonly FormAccount[], preferred: string | null): string {
  return (
    (active.find((a) => a.id === preferred) ?? active.find((a) => a.type !== 'lent') ?? active[0])
      ?.id ?? ''
  );
}

/** Whether the amount is in another currency than the account's (expenses, income, refunds). */
export function isForeign(form: FormState, accountCurrency: string): boolean {
  return (
    form.type !== 'transfer' &&
    form.type !== 'investment' &&
    form.type !== 'redemption' &&
    form.originalCurrency !== '' &&
    form.originalCurrency !== accountCurrency
  );
}

/**
 * The amount's currency chip (SPEC §6.3, v0.36): another currency records a spend in it on the
 * same account, estimated from the day's rate until the actual charge is entered; the account's
 * own currency turns that off. The large amount keeps what was typed.
 */
export function withCurrency(form: FormState, code: string, accountCurrency: string): FormState {
  const wasForeign = isForeign(form, accountCurrency);
  const large = wasForeign ? form.originalAmount : form.amount;
  if (code === accountCurrency) {
    return {
      ...form,
      originalCurrency: '',
      originalAmount: '',
      amount: large,
      amountMode: 'actual',
    };
  }
  return {
    ...form,
    originalCurrency: code,
    originalAmount: large,
    amount: wasForeign ? form.amount : '',
    amountMode: wasForeign ? form.amountMode : 'estimate',
  };
}

/**
 * After the account or type changes: a "foreign" currency that is now the account's own, or a
 * type without one (transfers, trades), stops being a foreign spend; what was typed in the
 * large amount stays there.
 */
export function settleCurrency(form: FormState, accountCurrency: string): FormState {
  if (form.originalCurrency === '' || isForeign(form, accountCurrency)) return form;
  return {
    ...form,
    amount: form.originalAmount || form.amount,
    originalCurrency: '',
    originalAmount: '',
    amountMode: 'actual',
  };
}

/** A saved transaction, as the form edits it. */
export function editState(existing: Transaction, accounts: readonly FormAccount[]): FormState {
  const counterCurrency = accounts.find((a) => a.id === existing.counterAccountId)?.currency;
  return {
    type: existing.type,
    accountId: existing.accountId,
    counterAccountId: existing.counterAccountId ?? '',
    amount: toDecimalString(existing.amount, existing.currency),
    counterAmount:
      counterCurrency && counterCurrency !== existing.currency && existing.counterAmount !== null
        ? toDecimalString(existing.counterAmount, counterCurrency)
        : '',
    categoryId: existing.categoryId,
    date: existing.date,
    merchant: existing.merchant ?? '',
    note: existing.note ?? '',
    originalCurrency: existing.originalCurrency ?? '',
    originalAmount:
      existing.originalAmount !== null && existing.originalCurrency
        ? toDecimalString(existing.originalAmount, existing.originalCurrency)
        : '',
    amountMode: existing.amountIsEstimate ? 'estimate' : 'actual',
    baseRate: '',
    baseRateFor: '',
    editRate: false,
    labelIds: existing.labels.map((l) => l.id),
    folioId: existing.folioId ?? '',
    quantity: existing.quantity !== null ? formatQuantity(existing.quantity) : '',
    charges: existing.charges !== null ? toDecimalString(existing.charges, existing.currency) : '',
    instrumentId: existing.instrumentId ?? '',
  };
}

/**
 * A new transaction from the URL: `?type=`, `?accountId=`, `?date=`, `?categoryId=`,
 * `?merchant=` (Record refund, v0.36), `?folioId=` and `?instrumentId=` (Invest, Redeem and
 * Record dividend from an instrument's page). The account is the one asked for, else the last
 * one used for the type (`lastAccountId`).
 */
export function newState(
  active: readonly FormAccount[],
  params: URLSearchParams,
  lastAccountId: (type: TxnType) => string | null,
): FormState {
  const typeParam = params.get('type');
  const type = (TXN_TYPES as readonly string[]).includes(typeParam ?? '')
    ? (typeParam as TxnType)
    : 'expense';
  const dateParam = params.get('date');
  // A transfer's To (v0.40, Pay bill on a card's page): the From default then skips it.
  const to =
    type === 'transfer' ? active.find((a) => a.id === params.get('toAccountId')) : undefined;
  return {
    type,
    accountId: defaultAccountId(
      to ? active.filter((a) => a.id !== to.id) : active,
      params.get('accountId') ?? lastAccountId(type),
    ),
    counterAccountId: to?.id ?? '',
    amount: '',
    counterAmount: '',
    categoryId: params.get('categoryId'),
    date: dateParam && isValidDate(dateParam) ? dateParam : todayLocal(),
    merchant: (params.get('merchant') ?? '').slice(0, 100),
    note: '',
    originalCurrency: '',
    originalAmount: '',
    amountMode: 'actual',
    baseRate: '',
    baseRateFor: '',
    editRate: false,
    labelIds: [],
    folioId: params.get('folioId') ?? '',
    quantity: '',
    charges: '',
    instrumentId: params.get('instrumentId') ?? '',
  };
}

/** The form filled from an Inbox item's draft; what the draft lacks keeps the usual default. */
export function draftState(
  d: InboxDraft,
  active: readonly FormAccount[],
  lastAccountId: (type: TxnType) => string | null,
): FormState {
  const blank = newState(active, new URLSearchParams(), lastAccountId);
  const account = active.find((a) => a.id === d.accountId);
  const currency = account?.currency ?? d.currency;
  const foreign = d.originalAmount !== null && d.originalCurrency !== null;
  return {
    ...blank,
    type: d.type,
    // Unmatched: the owner picks the account (no silent default).
    accountId: account?.id ?? '',
    counterAccountId: d.counterAccountId ?? '',
    amount: d.amount !== null ? toDecimalString(d.amount, currency) : '',
    categoryId: d.categoryId,
    date: d.date,
    merchant: d.merchant ?? '',
    note: d.note ?? '',
    originalCurrency: foreign ? d.originalCurrency! : '',
    originalAmount: foreign ? toDecimalString(d.originalAmount!, d.originalCurrency!) : '',
    amountMode: foreign && d.amount === null ? 'estimate' : 'actual',
    folioId: d.folioId ?? '',
    quantity: d.quantity !== null ? formatQuantity(d.quantity) : '',
  };
}

/** Record refund, on an expense's Edit: Add with the expense's category, account and merchant (v0.36). */
export function refundHref(t: Pick<Transaction, 'categoryId' | 'accountId' | 'merchant'>): string {
  const q = new URLSearchParams({ type: 'refund', accountId: t.accountId });
  if (t.categoryId) q.set('categoryId', t.categoryId);
  if (t.merchant) q.set('merchant', t.merchant);
  return `/add?${q.toString()}`;
}

/**
 * What the form is about to save, as the Inbox item's draft (SPEC §6.7, v0.62): what the owner
 * changed, over what only the message knows (its reference, time and place). `amount` and
 * `originalAmount` are the parsed ones, null while they can't be read.
 */
export function draftFromForm(
  form: FormState,
  draft: InboxDraft,
  now: { currency: string; amount: number | null; originalAmount: number | null },
): InboxDraft {
  const foreign = isForeign(form, now.currency);
  return {
    ...draft,
    type: form.type,
    date: form.date,
    accountId: form.accountId || null,
    counterAccountId: (form.type === 'transfer' && form.counterAccountId) || null,
    amount: now.amount,
    currency: now.currency,
    originalAmount: foreign ? now.originalAmount : null,
    originalCurrency: foreign ? form.originalCurrency : null,
    categoryId: form.categoryId,
    merchant: form.merchant.trim() || null,
    note: form.note.trim() || null,
  };
}

const NOTE_PREVIEW = 24;

/**
 * The Details line's summary (SPEC §6.2): what's filled in ("Swiggy · 1 label"), or what the
 * section holds when nothing is.
 */
export function detailsSummary({
  merchant,
  note,
  labelCount,
  time,
  merchantWord = 'merchant',
}: {
  merchant: string | null;
  note: string;
  labelCount: number;
  /** The event's time from the message ("14:32"), if any. */
  time?: string | null;
  /** "merchant", or "payer" for income; null when the type has none (transfers, trades). */
  merchantWord?: string | null;
}): string {
  const parts: string[] = [];
  const m = merchant?.trim();
  if (m) parts.push(m);
  const n = note.trim();
  if (n) parts.push(n.length > NOTE_PREVIEW ? `${n.slice(0, NOTE_PREVIEW - 1).trimEnd()}…` : n);
  if (labelCount > 0) parts.push(`${labelCount} label${labelCount === 1 ? '' : 's'}`);
  if (time) parts.push(`at ${time}`);
  if (parts.length > 0) return parts.join(' · ');
  return merchantWord ? `Add ${merchantWord}, note, labels` : 'Add note, labels';
}

/** "HDFC ··4321": an account as the form's chips and sheets name it. */
export function accountName(a: { name: string; last4: string | null }): string {
  return a.last4 ? `${a.name} ··${a.last4}` : a.name;
}

/**
 * A transaction Add may be repeating (SPEC §6.2, v0.47), as the line above Save names it:
 * "Swiggy · ₹450.00 · Yesterday". The merchant, else the category (a transfer: its two accounts;
 * a trade: its type), the amount with its currency, and the day.
 */
export function duplicateText(
  t: Duplicate,
  names: DuplicateNames,
  money: (minor: number, currency: string) => string,
  today: string = todayLocal(),
): string {
  return [duplicateWhat(t, names), money(t.amount, t.currency), dayLabel(t.date, today)].join(
    ' · ',
  );
}

/**
 * The same for the Inbox's form, in full (SPEC §6.7, v0.62): "Yesterday · Expense · Swiggy ·
 * Axis Card · ₹450", "Today · Transfer · HDFC Bank → Axis Card · ₹1,000".
 */
export function duplicateDetail(
  t: Duplicate,
  names: DuplicateNames,
  money: (minor: number, currency: string) => string,
  today: string = todayLocal(),
): string {
  const type = TXN_TYPE_LABEL[t.type];
  const what = duplicateWhat(t, names);
  return [
    dayLabel(t.date, today),
    type,
    ...(what === type ? [] : [what]),
    // A transfer's two accounts are already named.
    ...(t.type === 'transfer' ? [] : [nameIn(names.accounts, t.accountId)]),
    money(t.amount, t.currency),
  ].join(' · ');
}

/** "Expense · Axis Card", "Transfer · HDFC Bank → Axis Card": what a phone's row cuts off. */
export function typeAndAccounts(
  t: Pick<Transaction, 'type' | 'accountId' | 'counterAccountId'>,
  accounts: DuplicateNames['accounts'],
): string {
  const from = nameIn(accounts, t.accountId);
  const to = t.type === 'transfer' ? ` → ${nameIn(accounts, t.counterAccountId)}` : '';
  return `${TXN_TYPE_LABEL[t.type]} · ${from}${to}`;
}

type Duplicate = Pick<
  Transaction,
  | 'type'
  | 'merchant'
  | 'categoryId'
  | 'accountId'
  | 'counterAccountId'
  | 'amount'
  | 'currency'
  | 'date'
>;
interface DuplicateNames {
  accounts: readonly { id: string; name: string }[];
  categories: readonly Category[];
}

const nameIn = (accounts: DuplicateNames['accounts'], id: string | null) =>
  accounts.find((a) => a.id === id)?.name ?? 'Unknown account';

function duplicateWhat(t: Duplicate, { accounts, categories }: DuplicateNames): string {
  if (t.type === 'transfer') {
    return `${nameIn(accounts, t.accountId)} → ${nameIn(accounts, t.counterAccountId)}`;
  }
  return (
    t.merchant?.trim() ||
    (t.type === 'investment' || t.type === 'redemption'
      ? TXN_TYPE_LABEL[t.type]
      : categoryPath(categories, t.categoryId) || 'Uncategorized')
  );
}
