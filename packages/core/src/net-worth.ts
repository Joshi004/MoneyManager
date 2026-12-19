/**
 * Net worth (SPEC §6.6, v0.15/v0.21; PLAN 8.7b): Total Cash + the portfolio's current value + the
 * open `other` accounts' values, in the base currency at current rates and prices.
 */
import type { AccountType } from './schemas';
import { isTotalCashType } from './tally';

export interface NetWorthAccount {
  id: string;
  type: AccountType;
  status: 'active' | 'closed';
  hideBalance: boolean;
  currency: string;
  /** In the account's currency. */
  balance: number;
  /** In the base currency at the latest rate; null without one. */
  baseBalance?: number | null | undefined;
}

export interface NetWorth {
  /** The Total Cash accounts (card debt subtracts). */
  cash: number;
  /** The portfolio's current value. */
  investments: number;
  /** The open `other` accounts: assets outside the portfolio. */
  other: number;
  total: number;
  /** Accounts left out because their currency has no rate yet. */
  unconverted: string[];
}

/** Net worth from the open accounts whose balance is shown, and the portfolio's current value. */
export function netWorth(
  accounts: readonly NetWorthAccount[],
  base: string,
  investments: number,
): NetWorth {
  let cash = 0;
  let other = 0;
  const unconverted: string[] = [];
  for (const a of accounts) {
    if (a.status !== 'active' || a.hideBalance) continue;
    const value = a.currency === base ? a.balance : (a.baseBalance ?? null);
    if (value === null) {
      unconverted.push(a.id);
      continue;
    }
    if (isTotalCashType(a.type)) cash += value;
    else other += value;
  }
  return { cash, investments, other, total: cash + investments + other, unconverted };
}
