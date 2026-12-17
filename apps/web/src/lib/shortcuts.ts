import type { Account } from '@mm/core';

type ShortcutAccount = Pick<Account, 'id' | 'name' | 'type' | 'currency' | 'status'> & {
  balance: number;
};

export type ShortcutKind = 'card' | 'lend' | 'repay';

export interface TransferPrefill {
  accountId: string;
  counterAccountId: string;
  /** Minor units, when there's an obvious amount (the card's outstanding balance). */
  amount?: number;
}

export type ShortcutResult =
  { ok: true; prefill: TransferPrefill } | { ok: false; message: string };

const CASH_TYPES = new Set(['bank', 'wallet', 'cash', 'other']);

/** Pick a money account in `currency`, preferring the last one used. */
function pickCashAccount(
  accounts: readonly ShortcutAccount[],
  currency: string,
  lastId: string | null,
) {
  const eligible = accounts.filter(
    (a) => a.status === 'active' && CASH_TYPES.has(a.type) && a.currency === currency,
  );
  return (
    eligible.find((a) => a.id === lastId) ?? eligible.find((a) => a.type === 'bank') ?? eligible[0]
  );
}

/**
 * Prefill a transfer for the "Pay card bill", "Lend" and "Get repaid" shortcuts.
 * Card payments and lending are stored as transfers between own accounts (SPEC §6.2).
 */
export function shortcutPrefill(
  kind: ShortcutKind,
  accounts: readonly ShortcutAccount[],
  lastAccountId: string | null,
): ShortcutResult {
  const active = accounts.filter((a) => a.status === 'active');

  if (kind === 'card') {
    const cards = active
      .filter((a) => a.type === 'credit_card')
      .sort((a, b) => a.balance - b.balance);
    const card = cards[0];
    if (!card) return { ok: false, message: 'Add a credit card account first.' };
    const from = pickCashAccount(active, card.currency, lastAccountId);
    if (!from)
      return {
        ok: false,
        message: `Add a ${card.currency} bank account to pay ${card.name} from.`,
      };
    return {
      ok: true,
      prefill: {
        accountId: from.id,
        counterAccountId: card.id,
        ...(card.balance < 0 ? { amount: -card.balance } : {}),
      },
    };
  }

  const lent = active.find((a) => a.type === 'lent');
  if (!lent) return { ok: false, message: 'Add an account of type "Lent" first.' };
  const cash = pickCashAccount(active, lent.currency, lastAccountId);
  if (!cash) return { ok: false, message: `Add a ${lent.currency} bank account first.` };
  return kind === 'lend'
    ? { ok: true, prefill: { accountId: cash.id, counterAccountId: lent.id } }
    : { ok: true, prefill: { accountId: lent.id, counterAccountId: cash.id } };
}
