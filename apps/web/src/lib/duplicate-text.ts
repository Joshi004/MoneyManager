/**
 * How a possible duplicate is named: above Add's Save, in the Inbox's form and in its question.
 * Loaded once there is one (the form is in the main chunk).
 */
import { todayLocal, type Category, type Transaction } from '@mm/core';
import { categoryPath } from './categories';
import { dayLabel } from './dates';
import { TXN_TYPE_LABEL } from './labels';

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
