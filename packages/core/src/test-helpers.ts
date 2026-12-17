/** Small builders for unit tests (synthetic data only). */
import type { BalanceAccount, BalanceTransaction } from './balance';
import type { SummaryTransaction } from './summary';

export type TestTxn = BalanceTransaction & SummaryTransaction;

export function acct(id: string, openingBalance = 0, openingDate = '2026-01-01'): BalanceAccount {
  return { id, openingBalance, openingDate };
}

export function txn(
  partial: Partial<TestTxn> & Pick<TestTxn, 'type' | 'accountId' | 'amount'>,
): TestTxn {
  return {
    status: 'confirmed',
    date: '2026-12-10',
    counterAccountId: null,
    counterAmount: partial.type === 'transfer' ? partial.amount : null,
    currency: 'INR',
    categoryId: null,
    deletedAt: null,
    ...partial,
  };
}
