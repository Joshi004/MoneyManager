/** The transfer presets of Add: Pay card bill, Lend and Get repaid (SPEC §6.2). */
import type { Account } from '@mm/core';

type ShortcutAccount = Pick<Account, 'id' | 'name' | 'type' | 'currency' | 'status'> & {
  balance: number;
  hideBalance?: boolean;
  baseBalance?: number | null;
};

export interface TransferPrefill {
  accountId: string;
  counterAccountId: string;
  /** Minor units, when there's an obvious amount (the card's outstanding balance). */
  amount?: number;
}

export type ShortcutResult =
  { ok: true; prefill: TransferPrefill } | { ok: false; message: string };

const CASH_TYPES = new Set(['bank', 'wallet', 'cash', 'other']);

/** Pick a money account (in `currency`, when given), preferring the last one used. */
export function pickCashAccount<A extends ShortcutAccount>(
  accounts: readonly A[],
  lastId: string | null,
  currency?: string,
): A | undefined {
  const eligible = accounts.filter(
    (a) =>
      a.status === 'active' &&
      !a.hideBalance &&
      CASH_TYPES.has(a.type) &&
      (currency === undefined || a.currency === currency),
  );
  return (
    eligible.find((a) => a.id === lastId) ?? eligible.find((a) => a.type === 'bank') ?? eligible[0]
  );
}

/** Pay card bill: the card that owes the most, for the amount owed. */
export function cardPrefill(
  accounts: readonly ShortcutAccount[],
  lastAccountId: string | null,
): ShortcutResult {
  const [card] = accounts
    .filter((a) => a.status === 'active' && a.type === 'credit_card')
    .sort((a, b) => a.balance - b.balance);
  if (!card) return { ok: false, message: 'Add a credit card account first.' };
  const from = pickCashAccount(accounts, lastAccountId, card.currency);
  if (!from) {
    return {
      ok: false,
      message: `Add a ${card.currency} bank account to pay ${card.name} from.`,
    };
  }
  return {
    ok: true,
    prefill: {
      accountId: from.id,
      counterAccountId: card.id,
      ...(card.balance < 0 ? { amount: -card.balance } : {}),
    },
  };
}

/** Get repaid: the open Owed balances that owe something, the largest first. */
export function owingBalances<A extends ShortcutAccount>(accounts: readonly A[]): A[] {
  return accounts
    .filter((a) => a.type === 'lent' && a.status === 'active' && !a.hideBalance && a.balance > 0)
    .sort((a, b) => (b.baseBalance ?? 0) - (a.baseBalance ?? 0) || a.name.localeCompare(b.name));
}

/**
 * Where a repayment lands to start with: the last account used, when it is in the balance's
 * currency; else another in it; else any (the form then asks what arrived).
 */
export const repayAccount = <A extends ShortcutAccount>(
  accounts: readonly A[],
  lastAccountId: string | null,
  currency: string,
): A | undefined =>
  pickCashAccount(accounts, lastAccountId, currency) ?? pickCashAccount(accounts, lastAccountId);

/** Get repaid from one of them: the whole balance. */
export function repayPrefill(
  owed: ShortcutAccount,
  accounts: readonly ShortcutAccount[],
  lastAccountId: string | null,
): ShortcutResult {
  const to = repayAccount(accounts, lastAccountId, owed.currency);
  if (!to) return { ok: false, message: `Add a ${owed.currency} bank account first.` };
  return {
    ok: true,
    prefill: { accountId: owed.id, counterAccountId: to.id, amount: owed.balance },
  };
}
