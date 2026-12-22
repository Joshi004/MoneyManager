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
 * The parts of the household's wealth (SPEC §6.6, v0.41), in display order: cash (bank, wallet
 * and cash accounts), stocks and mutual funds (the portfolio), money lent, other assets (`other`
 * accounts) and card debt (credit cards).
 */
export type WealthClass = 'cash' | 'stocks' | 'funds' | 'lent' | 'other' | 'debt';

export const WEALTH_CLASSES: readonly WealthClass[] = [
  'cash',
  'stocks',
  'funds',
  'lent',
  'other',
  'debt',
];

/** The classes an account can belong to (the portfolio's are stocks and funds). */
export type AccountWealthClass = Exclude<WealthClass, 'stocks' | 'funds'>;

/**
 * Which part of the household's wealth an account belongs to (UX_PLAN U10, U11): bank, wallet
 * and cash accounts are cash; credit cards are debt; lent money and other assets are their own.
 */
export function accountWealthClass(type: AccountType): AccountWealthClass {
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

export interface WealthClassValue {
  class: WealthClass;
  /** In the base currency; card debt as what is owed (positive), so a card in credit is negative. */
  value: number;
  /** The accounts behind it; null for stocks and funds (the portfolio). */
  count: number | null;
  /** Share of the assets in basis points; null when the class adds nothing to them. */
  shareBp: number | null;
}

export interface NetWorthComposition {
  /** Every class in display order, zero ones included. */
  classes: WealthClassValue[];
  /** The classes that add to net worth. */
  assets: number;
  /** The classes that take from it: card debt, and any class below zero (an overdrawn account). */
  owed: number;
  /** assets − owed: the same figure as `netWorth(...).total`. */
  total: number;
  /** Accounts left out because their currency has no rate yet. */
  unconverted: string[];
}

/** What each class adds to net worth: its value, or minus what the cards owe. */
const contribution = (c: WealthClassValue) => (c.class === 'debt' ? -c.value : c.value);

/**
 * Shares of a whole by largest remainder, in basis points, so they always sum to 10 000.
 * Ties go to the earlier entry.
 */
export function sharesBp(values: readonly number[]): number[] {
  const whole = values.reduce((s, v) => s + v, 0);
  if (whole <= 0) return values.map(() => 0);
  const exact = values.map((v) => (v * 10_000) / whole);
  const out = exact.map(Math.floor);
  let left = 10_000 - out.reduce((s, v) => s + v, 0);
  const order = exact
    .map((v, i) => ({ i, rest: v - Math.floor(v) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i]! += 1;
    left -= 1;
  }
  return out;
}

/**
 * Net worth by class (SPEC §6.6, v0.41): the open accounts whose balance is shown, in the base
 * currency at current rates, and the portfolio's current value by type. Each class that adds to
 * net worth has its share of the assets (largest remainder, summing to 100 %).
 */
export function netWorthComposition(
  accounts: readonly NetWorthAccount[],
  base: string,
  portfolio: { stocks: number; funds: number },
): NetWorthComposition {
  const byClass = new Map<WealthClass, WealthClassValue>(
    WEALTH_CLASSES.map((c) => [
      c,
      { class: c, value: 0, count: c === 'stocks' || c === 'funds' ? null : 0, shareBp: null },
    ]),
  );
  byClass.get('stocks')!.value = portfolio.stocks;
  byClass.get('funds')!.value = portfolio.funds;
  const unconverted: string[] = [];
  for (const a of accounts) {
    if (a.status !== 'active' || a.hideBalance) continue;
    const value = a.currency === base ? a.balance : (a.baseBalance ?? null);
    if (value === null) {
      unconverted.push(a.id);
      continue;
    }
    const kind = accountWealthClass(a.type);
    const entry = byClass.get(kind)!;
    entry.value += kind === 'debt' ? -value : value;
    entry.count! += 1;
  }
  const classes = WEALTH_CLASSES.map((c) => byClass.get(c)!);
  const adding = classes.filter((c) => contribution(c) > 0);
  const shares = sharesBp(adding.map(contribution));
  for (const [i, c] of adding.entries()) c.shareBp = shares[i]!;
  const assets = adding.reduce((s, c) => s + contribution(c), 0);
  const owed = classes.reduce((s, c) => s + Math.max(0, -contribution(c)), 0);
  return { classes, assets, owed, total: assets - owed, unconverted };
}
