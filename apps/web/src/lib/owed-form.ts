/**
 * The owed part in the Add and Edit form (SPEC §6.2 *Owed*, Phase 15): whose balance a name is, how
 * much of the payment is theirs and what a repayment leaves over. Pure and tested; the rules
 * themselves are in @mm/core's owed.ts. What only the lazy chunk needs is in owed-people.ts, and
 * what only saving does in owed-entry.ts (the form is in the main chunk).
 */
import {
  countsTowardBalance,
  evaluateAmount,
  owedStart,
  storedRows,
  toDecimalString,
  transactionEffect,
  type EvaluateAmountResult,
  type Transaction,
  type TxnType,
} from '@mm/core';
import type { AccountWithBalance } from '@/data';

/** The part as the form holds it. */
export interface PartForm {
  /** The linked entry's id; an edit keeps the stored one. */
  id: string;
  /** The id of their balance, if one is made for this payment. */
  newId: string;
  /** Whose it is, by name: one person has one balance per currency. Empty until chosen. */
  person: string;
  /** Theirs, in the currency paid. Empty: what `defaultPart` says, following the payment. */
  amount: string;
  note: string;
}

export type OwedBalance = Pick<
  AccountWithBalance,
  'id' | 'name' | 'type' | 'status' | 'currency' | 'balance'
> & { hideBalance?: boolean; baseBalance?: number | null };

export const nameKey = (name: string) => name.trim().toLowerCase();
export const isOpen = (a: OwedBalance) =>
  a.type === 'lent' && a.status === 'active' && !a.hideBalance;

/** Someone's balance in a currency. `keepId` is the one a saved payment uses, even if closed. */
export function balanceOf<A extends OwedBalance>(
  accounts: readonly A[],
  person: string,
  currency: string,
  keepId?: string | null,
): A | undefined {
  const theirs = accounts.filter(
    (a) => a.type === 'lent' && a.currency === currency && nameKey(a.name) === nameKey(person),
  );
  return theirs.find((a) => a.id === keepId) ?? theirs.find(isOpen);
}

/** An account's balance as if `existing` weren't recorded: what an edit starts from. */
export function balanceWithout(
  account: { id: string; balance: number },
  existing: Transaction | undefined,
): number {
  if (!existing || !countsTowardBalance(existing)) return account.balance;
  return storedRows(existing).reduce(
    (sum, row) => sum - transactionEffect(row, account.id),
    account.balance,
  );
}

/**
 * How much is theirs until the owner says otherwise: all of an expense; of a payment received,
 * what they owe, at most all of it. Null when there is nothing to start from.
 */
export function defaultPart(type: TxnType, total: number | null, owed: number): number | null {
  const part = type === 'income' && total !== null ? Math.min(total, owed) : total;
  return part !== null && part > 0 ? part : null;
}

/** The part's amount: as typed, else the one it starts with. */
export function readPart(
  text: string,
  currency: string,
  start: number | null,
): EvaluateAmountResult {
  return text.trim() === '' && start !== null
    ? { ok: true, minor: start, isExpression: false }
    : evaluateAmount(text, currency);
}

/** An amount as the owner would type it: "300", "45.50". */
export const plainAmount = (minor: number, currency: string) =>
  toDecimalString(minor, currency).replace(/\.0+$/, '');

/**
 * What a repayment brings beyond what they owe (SPEC §6.2, *Got paid back*): the form asks what it
 * is. Null when it brings no more, and for a balance that is already settled or below zero.
 */
export function surplusOf(
  form: { type: TxnType; amount: number | null },
  from: { type: string } | undefined,
  to: { type: string } | undefined,
  held: number,
): { held: number; rest: number } | null {
  if (form.type !== 'transfer' || from?.type !== 'lent' || !to || to.type === 'lent') return null;
  if (form.amount === null || held <= 0 || form.amount <= held) return null;
  return { held, rest: form.amount - held };
}

/**
 * How the form's payment is saved:
 * - `split`: a repayment with an income in it, as an income with the part paid back;
 * - `repaid`: an income that is all paid back, as a transfer from their balance;
 * - `asEntered`: everything else.
 */
export type SavedAs = 'asEntered' | 'split' | 'repaid';

/** A balance made in the form: created with the entry that uses it. */
export function newBalance(
  id: string,
  name: string,
  currency: string,
  date: string,
): AccountWithBalance {
  return {
    id,
    name,
    type: 'lent',
    institution: null,
    currency,
    last4: null,
    cards: [],
    holderNames: [],
    openingBalance: 0,
    openingDate: owedStart(date),
    status: 'active',
    closedOn: null,
    notes: null,
    hideBalance: false,
    createdAt: '',
    updatedAt: '',
    deletedAt: null,
    balance: 0,
  };
}
