/**
 * Owed balances on the Accounts pages (SPEC §6.2 *Owed*, v0.63): who is settled, and what a
 * balance's page offers. An Owed balance is an account of type `lent`, one per person or company
 * and currency.
 */
import type { Transaction } from '@mm/core';

/** The balances still open, and those at 0, which the group collapses. The order is kept. */
export function splitSettled<A extends { balance: number }>(
  accounts: readonly A[],
): { open: A[]; settled: A[] } {
  return {
    open: accounts.filter((a) => a.balance !== 0),
    settled: accounts.filter((a) => a.balance === 0),
  };
}

/** The last expense taken from a balance: what the next one starts with. */
export type LastExpense = Pick<Transaction, 'categoryId' | 'merchant' | 'amount'>;

/** From its latest expenses, newest first: a Reset balance entry isn't one. */
export const lastExpenseFrom = <T extends Pick<Transaction, 'accountId' | 'isAdjustment'>>(
  expenses: readonly T[],
  balanceId: string,
): T | undefined => expenses.find((t) => t.accountId === balanceId && !t.isAdjustment);

export type OwedActionKey = 'paid_back' | 'expense' | 'lend' | 'write_off' | 'pay_back';

export interface OwedAction {
  key: OwedActionKey;
  label: string;
  href: string;
}

/**
 * What a balance's page offers (SPEC §6.2), each the Add form prefilled and coming back here:
 * - they owe the owner: Got paid back, Use for an expense, Lend more, Write off;
 * - the owner owes them: Pay back, Use for an expense, Lend more;
 * - settled: Lend more.
 */
export function owedActions(
  { id, balance }: { id: string; balance: number },
  { bankId, last }: { bankId: string | undefined; last: LastExpense | undefined },
): OwedAction[] {
  const amount = Math.abs(balance);
  const link = (
    key: OwedActionKey,
    label: string,
    params: Record<string, string | number | null | undefined>,
  ): OwedAction => {
    const q = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) {
      if (value !== null && value !== undefined && value !== '') q.set(name, String(value));
    }
    q.set('returnTo', `/accounts/${id}`);
    return { key, label, href: `/add?${q.toString()}` };
  };
  const lend = link('lend', 'Lend more', { type: 'transfer', toAccountId: id });
  if (balance === 0) return [lend];
  const expense = link('expense', 'Use for an expense', {
    type: 'expense',
    accountId: id,
    categoryId: last?.categoryId,
    merchant: last?.merchant,
    amount: last?.amount,
  });
  if (balance < 0) {
    return [
      link('pay_back', 'Pay back', { type: 'transfer', toAccountId: id, amount }),
      expense,
      lend,
    ];
  }
  return [
    link('paid_back', 'Got paid back', {
      type: 'transfer',
      accountId: id,
      toAccountId: bankId,
      amount,
    }),
    expense,
    lend,
    link('write_off', 'Write off', { type: 'expense', accountId: id, amount }),
  ];
}
