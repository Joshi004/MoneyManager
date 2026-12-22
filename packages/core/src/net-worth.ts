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

/**
 * Which part of the household's wealth an account belongs to (UX_PLAN U10, U11): bank, wallet
 * and cash accounts are cash; credit cards are debt; lent money and other assets are their own.
 */
export type WealthClass = 'cash' | 'debt' | 'lent' | 'other';

export function accountWealthClass(type: AccountType): WealthClass {
  switch (type) {
    case 'bank':
    case 'wallet':
    case 'cash':
      return 'cash';
    case 'credit_card':
      return 'debt';
    case 'lent':
      return 'lent';
    case 'other':
      return 'other';
  }
}

export interface AccountsSummary {
  /** Bank, wallet and cash accounts, in the base currency. */
  cash: number;
  /** What the credit cards owe, as a positive amount (a card in credit lowers it). */
  cardDebt: number;
  /** Cash or card accounts left out because their currency has no rate yet. */
  unconverted: string[];
  /** A figure includes an account converted at the current rate. */
  approximate: boolean;
}

/**
 * The Accounts list's summary line (SPEC §6.1, v0.40): "Cash ₹A · Card debt ₹B", over the open
 * accounts whose balance is shown, in the base currency at current rates. Cash − Card debt is
 * exactly what these accounts add up to.
 */
export function accountsSummary(
  accounts: readonly NetWorthAccount[],
  base: string,
): AccountsSummary {
  let cash = 0;
  let cardDebt = 0;
  let approximate = false;
  const unconverted: string[] = [];
  for (const a of accounts) {
    if (a.status !== 'active' || a.hideBalance) continue;
    const kind = accountWealthClass(a.type);
    if (kind !== 'cash' && kind !== 'debt') continue;
    const value = a.currency === base ? a.balance : (a.baseBalance ?? null);
    if (value === null) {
      unconverted.push(a.id);
      continue;
    }
    if (a.currency !== base) approximate = true;
    if (kind === 'cash') cash += value;
    else cardDebt -= value;
  }
  return { cash, cardDebt, unconverted, approximate };
}
