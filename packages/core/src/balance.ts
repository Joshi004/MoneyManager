import type { Account, Transaction } from './schemas';

/** The fields of an account that a balance depends on. */
export type BalanceAccount = Pick<Account, 'id' | 'openingBalance' | 'openingDate'>;

/** The fields of a transaction that a balance depends on. */
export type BalanceTransaction = Pick<
  Transaction,
  'type' | 'status' | 'date' | 'accountId' | 'counterAccountId' | 'amount' | 'counterAmount'
> & { deletedAt: string | null };

/** Only confirmed, non-deleted transactions move money. Pending and ignored ones don't. */
export function countsTowardBalance(t: Pick<BalanceTransaction, 'status' | 'deletedAt'>): boolean {
  return t.status === 'confirmed' && t.deletedAt === null;
}

/**
 * The signed effect of one transaction on one account, in that account's minor units:
 * expense −, refund +, income +, transfer − on the source and + on the destination, investment −
 * (money into a holding) and redemption + (money back from one).
 * Returns 0 if the transaction doesn't touch the account.
 */
export function transactionEffect(t: BalanceTransaction, accountId: string): number {
  let effect = 0;
  if (t.accountId === accountId) {
    switch (t.type) {
      case 'expense':
      case 'transfer':
      case 'investment':
        effect -= t.amount;
        break;
      case 'income':
      case 'refund':
      case 'redemption':
        effect += t.amount;
        break;
    }
  }
  if (t.type === 'transfer' && t.counterAccountId === accountId) {
    effect += t.counterAmount ?? t.amount;
  }
  return effect;
}

/**
 * Account balance = opening balance + the effect of every confirmed transaction dated on or
 * after the account's opening date (SPEC §6.1), and on or before `asOf` when given.
 * Credit-card balances are negative when money is owed.
 */
export function accountBalance(
  account: BalanceAccount,
  transactions: readonly BalanceTransaction[],
  asOf?: string,
): number {
  let balance = account.openingBalance;
  for (const t of transactions) {
    if (!countsTowardBalance(t)) continue;
    if (t.date < account.openingDate) continue;
    if (asOf !== undefined && t.date > asOf) continue;
    balance += transactionEffect(t, account.id);
  }
  return balance;
}

/** Balances for many accounts in one pass over the transactions. */
export function balancesFor(
  accounts: readonly BalanceAccount[],
  transactions: readonly BalanceTransaction[],
  asOf?: string,
): Map<string, number> {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const result = new Map(accounts.map((a) => [a.id, a.openingBalance]));
  const apply = (accountId: string | null, t: BalanceTransaction) => {
    if (accountId === null) return;
    const account = byId.get(accountId);
    if (!account || t.date < account.openingDate) return;
    result.set(accountId, (result.get(accountId) ?? 0) + transactionEffect(t, accountId));
  };
  for (const t of transactions) {
    if (!countsTowardBalance(t)) continue;
    if (asOf !== undefined && t.date > asOf) continue;
    apply(t.accountId, t);
    if (t.type === 'transfer' && t.counterAccountId !== t.accountId) apply(t.counterAccountId, t);
  }
  return result;
}
