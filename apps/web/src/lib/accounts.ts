import { ACCOUNT_TYPES, type Account, type AccountType } from '@mm/core';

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
