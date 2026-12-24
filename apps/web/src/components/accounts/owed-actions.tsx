import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  EraserIcon,
  HandCoinsIcon,
  ReceiptTextIcon,
} from 'lucide-react';
import type * as React from 'react';
import { ActionTiles } from '@/components/accounts/account-actions';
import { getLastAccountId, useAccounts, useTransactions, type AccountWithBalance } from '@/data';
import { lastExpenseFrom, owedActions, type OwedActionKey } from '@/lib/owed';
import { repayAccount } from '@/lib/shortcuts';

const ICON: Record<OwedActionKey, React.ReactNode> = {
  paid_back: <ArrowDownLeftIcon aria-hidden />,
  pay_back: <ArrowUpRightIcon aria-hidden />,
  expense: <ReceiptTextIcon aria-hidden />,
  lend: <HandCoinsIcon aria-hidden />,
  write_off: <EraserIcon aria-hidden />,
};

/**
 * An Owed balance's actions (SPEC §6.2 *Owed*), in place of Add, Transfer and Reset balance: links
 * into the Add form, prefilled and changeable there, that come back to this page. Its own chunk.
 */
export default function OwedActions({ account }: { account: AccountWithBalance }) {
  const accounts = useAccounts();
  // The latest few: one from Reset balance isn't what the owner uses it for.
  const expenses = useTransactions({ accountId: account.id, type: 'expense', limit: 5 });
  const actions = owedActions(account, {
    bankId: repayAccount(accounts.data ?? [], getLastAccountId('transfer'), account.currency)?.id,
    last: lastExpenseFrom(expenses.data ?? [], account.id),
  });
  return (
    <ActionTiles items={actions.map((a) => ({ label: a.label, icon: ICON[a.key], to: a.href }))} />
  );
}
