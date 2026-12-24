import {
  ACCOUNT_TYPES,
  monthOf,
  OWED_WORDS,
  owedState,
  type Account,
  type AccountCard,
  type AccountType,
} from '@mm/core';
import { shortDate } from '@/lib/dates';
import { ACCOUNT_TYPE_LABEL } from '@/lib/labels';

type Groupable = Pick<Account, 'name' | 'type' | 'hideBalance' | 'status'> & {
  currency?: string;
  baseBalance?: number | null;
};

export interface AccountGroup<A> {
  type: AccountType;
  accounts: A[];
  /** The group's balance in the base currency; null when an account in it has no rate yet. */
  totalBase: number | null;
}

/**
 * Accounts grouped by type (SPEC §6.1, v0.24): Bank accounts, Credit cards, Wallets, Cash, Owed,
 * Other assets, each sorted by name (then currency: one person's two Owed balances), closed ones
 * last; empty groups are left out. Accounts whose balance is hidden are listed but don't count in
 * the total.
 */
export function groupAccounts<A extends Groupable>(accounts: readonly A[]): AccountGroup<A>[] {
  return ACCOUNT_TYPES.flatMap((type) => {
    const list = accounts
      .filter((a) => a.type === type)
      .sort(
        (x, y) =>
          Number(x.status === 'closed') - Number(y.status === 'closed') ||
          x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }) ||
          (x.currency ?? '').localeCompare(y.currency ?? ''),
      );
    if (list.length === 0) return [];
    let totalBase: number | null = 0;
    for (const a of list) {
      if (a.hideBalance) continue;
      totalBase = a.baseBalance == null || totalBase === null ? null : totalBase + a.baseBalance;
    }
    return [{ type, accounts: list, totalBase }];
  });
}

/** "2 cards" for an account's row, counting open cards only (SPEC v0.26), or null without any. */
export function cardCount(account: Pick<Account, 'cards'>): string | null {
  const n = account.cards.filter((c) => !c.closed).length;
  return n === 0 ? null : `${n} ${n === 1 ? 'card' : 'cards'}`;
}

/**
 * What an account's amount reads (SPEC §6.1, v0.40): a credit card shows what it owes as a
 * positive "Outstanding" amount ("Outstanding ₹0" when paid off), or "In credit" when overpaid; an
 * Owed balance (v0.63) reads "Owes you", "You owe" or "Settled" before the amount without its sign;
 * other accounts show their signed balance without a label.
 */
export interface AccountAmount {
  label: string | null;
  /** Minor units: the absolute value with a label, the signed balance otherwise. */
  minor: number;
}
export interface CardAmount extends AccountAmount {
  label: 'Outstanding' | 'In credit' | null;
}

export function cardAmount(isCard: boolean, balance: number): CardAmount {
  if (!isCard) return { label: null, minor: balance };
  return balance > 0
    ? { label: 'In credit', minor: balance }
    : { label: 'Outstanding', minor: -balance || 0 };
}

export function accountAmount(a: Pick<Account, 'type'> & { balance: number }): AccountAmount {
  if (a.type === 'lent') {
    return { label: OWED_WORDS[owedState(a.balance)], minor: Math.abs(a.balance) };
  }
  return cardAmount(a.type === 'credit_card', a.balance);
}

/** An Owed balance as text: "Owes you ₹500", "You owe ₹50", "Settled". */
export function owedBalanceText(
  balance: number,
  currency: string,
  money: (minor: number, currency: string) => string,
): string {
  const { label, minor } = accountAmount({ type: 'lent', balance });
  return minor === 0 ? label! : `${label} ${money(minor, currency)}`;
}

/**
 * A group's subtotal in the base currency, read like its accounts (the card group as
 * "Outstanding"); null when an account in it has no rate yet.
 */
export function groupTotal(
  group: Pick<AccountGroup<unknown>, 'type' | 'totalBase'>,
): CardAmount | null {
  return group.totalBase === null
    ? null
    : cardAmount(group.type === 'credit_card', group.totalBase);
}

/**
 * An account card's second line (UX_PLAN U10): "HDFC Bank · ··4321 · 2 cards", the institution
 * as typed, the last 4 digits and the open cards; with `type`, the type first ("Bank · …"); a
 * closed account ends with "Closed 3 Dec 2026". An Owed balance has no bank details: its line is
 * the word its amount belongs to ("Owes you"), or "Settled · AED", which has no amount beside it.
 */
export function accountDetail(
  a: Pick<Account, 'type' | 'institution' | 'last4' | 'status'> & {
    cards?: Account['cards'];
    closedOn?: string | null;
    currency?: string;
    balance?: number;
  },
  options: { type?: boolean; base?: string } = {},
): string {
  const closed =
    a.status === 'closed' ? (a.closedOn ? `Closed ${shortDate(a.closedOn)}` : 'Closed') : null;
  if (a.type === 'lent') {
    const state = owedState(a.balance ?? 0);
    return [
      // Closing a settled one says enough.
      closed && state === 'settled' ? null : OWED_WORDS[state],
      state === 'settled' && a.currency !== options.base ? a.currency : null,
      closed,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  return [
    options.type ? ACCOUNT_TYPE_LABEL[a.type] : null,
    a.institution?.trim() || null,
    a.last4 ? `··${a.last4}` : null,
    a.cards ? cardCount({ cards: a.cards }) : null,
    closed,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The month of the latest transaction ("See all" opens that month), or null without any. */
export function latestMonth(txns: readonly { date: string }[]): string | null {
  let latest: string | null = null;
  for (const t of txns) if (latest === null || t.date > latest) latest = t.date;
  return latest === null ? null : monthOf(latest);
}

/**
 * The next id in a list for ↑/↓ (`delta` −1 or +1): it stops at the ends; with nothing (or an id
 * no longer listed) selected, the first.
 */
export function nextId(
  ids: readonly string[],
  current: string | null,
  delta: number,
): string | null {
  const i = current === null ? -1 : ids.indexOf(current);
  if (i === -1) return ids[0] ?? null;
  return ids[Math.min(ids.length - 1, Math.max(0, i + delta))] ?? null;
}

/**
 * A linked card's name on the account page (SPEC §6.1, v0.40): "Debit ··8891" on a bank account,
 * "Card ··1234" on a credit card (an add-on or a replaced card).
 */
export function cardLabel(type: AccountType, last4: string): string {
  return `${type === 'bank' ? 'Debit' : 'Card'} ··${last4}`;
}

/**
 * The account's cards with the one at `index` closed or reopened, the rest as they are (SPEC
 * v0.26: a blocked or replaced card is closed, never removed). The array to PATCH.
 */
export function withCardClosed(
  cards: readonly AccountCard[],
  index: number,
  closed: boolean,
): AccountCard[] {
  return cards.map((c, i) => (i === index ? { ...c, closed } : { ...c }));
}

export interface AccountLinks {
  /** A transaction on the account (an expense by default; on a card, a spend on it). */
  add: string;
  /** A transfer from it, or on a credit card "Pay bill": a transfer to it. */
  transfer: { label: 'Transfer' | 'Pay bill'; href: string };
  /** Its transactions in the month of the latest one (the list is month-based). */
  all: (latest: string | null) => string;
}

/** Where the account page's actions lead (SPEC §6.1 and §6.2, v0.40). */
export function accountLinks(a: Pick<Account, 'id' | 'type'>): AccountLinks {
  const id = encodeURIComponent(a.id);
  return {
    add: `/add?accountId=${id}`,
    transfer:
      a.type === 'credit_card'
        ? { label: 'Pay bill', href: `/add?type=transfer&toAccountId=${id}` }
        : { label: 'Transfer', href: `/add?type=transfer&accountId=${id}` },
    all: (latest) => `/transactions?accountId=${id}${latest ? `&month=${latest}` : ''}`,
  };
}
