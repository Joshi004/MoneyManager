import { ACCOUNT_TYPES, monthOf, type Account, type AccountType } from '@mm/core';
import { shortDate } from '@/lib/dates';
import { ACCOUNT_TYPE_LABEL } from '@/lib/labels';

type Groupable = Pick<Account, 'name' | 'type' | 'hideBalance' | 'status'> & {
  baseBalance?: number | null;
};

export interface AccountGroup<A> {
  type: AccountType;
  accounts: A[];
  /** The group's balance in the base currency; null when an account in it has no rate yet. */
  totalBase: number | null;
}

/**
 * Accounts grouped by type (SPEC §6.1, v0.24): Bank accounts, Credit cards, Wallets, Cash, Lent,
 * Other assets, each sorted by name, closed ones last; empty groups are left out. Accounts whose balance is hidden
 * are listed but don't count in the total.
 */
export function groupAccounts<A extends Groupable>(accounts: readonly A[]): AccountGroup<A>[] {
  return ACCOUNT_TYPES.flatMap((type) => {
    const list = accounts
      .filter((a) => a.type === type)
      .sort(
        (x, y) =>
          Number(x.status === 'closed') - Number(y.status === 'closed') ||
          x.name.localeCompare(y.name, undefined, { sensitivity: 'base' }),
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
 * positive "Outstanding" amount ("Outstanding ₹0" when paid off), or "In credit" when overpaid;
 * other accounts show their signed balance without a label.
 */
export interface AccountAmount {
  label: 'Outstanding' | 'In credit' | null;
  /** Minor units: the absolute value for a credit card, the signed balance otherwise. */
  minor: number;
}

export function cardAmount(isCard: boolean, balance: number): AccountAmount {
  if (!isCard) return { label: null, minor: balance };
  return balance > 0
    ? { label: 'In credit', minor: balance }
    : { label: 'Outstanding', minor: -balance || 0 };
}

export function accountAmount(a: Pick<Account, 'type'> & { balance: number }): AccountAmount {
  return cardAmount(a.type === 'credit_card', a.balance);
}

/**
 * A group's subtotal in the base currency, read like its accounts (the card group as
 * "Outstanding"); null when an account in it has no rate yet.
 */
export function groupTotal(
  group: Pick<AccountGroup<unknown>, 'type' | 'totalBase'>,
): AccountAmount | null {
  return group.totalBase === null
    ? null
    : cardAmount(group.type === 'credit_card', group.totalBase);
}

/**
 * An account card's second line (UX_PLAN U10): "HDFC Bank · ··4321 · 2 cards", the institution
 * as typed, the last 4 digits and the open cards; with `type`, the type first ("Bank · …"); a
 * closed account ends with "Closed 3 Dec 2026".
 */
export function accountDetail(
  a: Pick<Account, 'type' | 'institution' | 'last4' | 'status'> & {
    cards?: Account['cards'];
    closedOn?: string | null;
  },
  options: { type?: boolean } = {},
): string {
  return [
    options.type ? ACCOUNT_TYPE_LABEL[a.type] : null,
    a.institution?.trim() || null,
    a.last4 ? `··${a.last4}` : null,
    a.cards ? cardCount({ cards: a.cards }) : null,
    a.status === 'closed' ? (a.closedOn ? `Closed ${shortDate(a.closedOn)}` : 'Closed') : null,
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
