/**
 * An account's balance month by month (SPEC §6.1 "Account card and page", v0.40; UX_PLAN U10):
 * the ledger's month-end balances, and the trend the account page draws from them and the closed
 * months' snapshots.
 */
import {
  countsTowardBalance,
  transactionEffect,
  type BalanceAccount,
  type BalanceTransaction,
} from './balance';
import { lastDayOfMonth } from './dates';

export interface MonthBalance {
  month: string;
  /** In the account's currency; null for a month that ends before the account's opening date. */
  balance: number | null;
}

/**
 * The account's balance at the end of each month (its last calendar day), by the rule of
 * `accountBalance`: the opening balance plus every confirmed transaction dated from the opening
 * date up to that day. `months` in ascending order. One sort and one pass over the transactions.
 */
export function monthEndBalances(
  account: BalanceAccount,
  transactions: readonly BalanceTransaction[],
  months: readonly string[],
): MonthBalance[] {
  const moves = transactions
    .filter((t) => countsTowardBalance(t) && t.date >= account.openingDate)
    .map((t) => ({ date: t.date, effect: transactionEffect(t, account.id) }))
    .filter((m) => m.effect !== 0)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let balance = account.openingBalance;
  let i = 0;
  return months.map((month) => {
    const end = lastDayOfMonth(month);
    while (i < moves.length && moves[i]!.date <= end) balance += moves[i++]!.effect;
    return { month, balance: end < account.openingDate ? null : balance };
  });
}

export type TrendSource = 'closed' | 'ledger' | 'today';

export interface TrendPoint {
  month: string;
  /** In the account's currency; null when nothing is known (before the account opened). */
  balance: number | null;
  /** A closed month's figure (its snapshot), the ledger's month-end, or today's balance. */
  source: TrendSource | null;
}

/**
 * The account page's month-end trend: for each month, the closed figure (snapshot) when there is
 * one, else the ledger's month-end balance; the current month is today's balance.
 */
export function balanceTrend(
  balance: {
    points: readonly { month: string; balance: number }[];
    ledger: readonly { month: string; balance: number }[];
    today: number;
  },
  months: readonly string[],
  currentMonth: string,
): TrendPoint[] {
  const closed = new Map(balance.points.map((p) => [p.month, p.balance]));
  const ledger = new Map(balance.ledger.map((p) => [p.month, p.balance]));
  return months.map((month) => {
    if (month === currentMonth) return { month, balance: balance.today, source: 'today' };
    const c = closed.get(month);
    if (c !== undefined) return { month, balance: c, source: 'closed' };
    const l = ledger.get(month);
    if (l !== undefined && month < currentMonth) return { month, balance: l, source: 'ledger' };
    return { month, balance: null, source: null };
  });
}
