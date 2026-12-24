import type { AccountType, TxnType } from '@mm/core';

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  bank: 'Bank',
  credit_card: 'Credit card',
  wallet: 'Wallet',
  cash: 'Cash',
  lent: 'Owed',
  other: 'Other',
};

/** Section headings when accounts are grouped by type (SPEC §6.1, v0.24). */
export const ACCOUNT_GROUP_LABEL: Record<AccountType, string> = {
  bank: 'Bank accounts',
  credit_card: 'Credit cards',
  wallet: 'Wallets',
  cash: 'Cash',
  lent: 'Owed',
  other: 'Other assets',
};

export const TXN_TYPE_LABEL: Record<TxnType, string> = {
  expense: 'Expense',
  income: 'Income',
  transfer: 'Transfer',
  refund: 'Refund',
  investment: 'Invest',
  redemption: 'Redeem',
};

/** Currencies offered first in pickers; any 3-letter code can be typed. */
export const COMMON_CURRENCIES = ['INR', 'AED', 'USD', 'EUR', 'GBP', 'SGD'];

/**
 * Label a transfer by the account types involved (SPEC §6.2): money to an Owed balance (`lent`) is
 * "Owed", from one "Paid back"; between two of them it is a plain transfer.
 */
export function transferLabel(
  fromType: AccountType | undefined,
  toType: AccountType | undefined,
): string {
  if (toType === 'credit_card' && fromType !== 'credit_card') return 'Card payment';
  if (toType === 'lent' && fromType !== 'lent') return 'Owed';
  if (fromType === 'lent' && toType !== 'lent') return 'Paid back';
  return 'Transfer';
}
