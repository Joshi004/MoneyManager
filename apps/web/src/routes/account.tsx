/**
 * One account's page, `/accounts/:id` (SPEC §6.1 v0.40, UX_PLAN U10.3): its card, its actions
 * (Add, Transfer or Pay bill, Reset balance; ⋯ Edit and Close, or the closed banner with Reopen;
 * an Owed balance has its own, SPEC §6.2 v0.63, and Reset balance in ⋯),
 * its balance at each month-end, its cards and its latest transactions. Edit (`?edit=1`) and
 * Reset balance (`?value=1`) open over it, as Add on the list (`?new=1`).
 */
import { todayLocal } from '@mm/core';
import { WalletIcon } from 'lucide-react';
import type * as React from 'react';
import { lazy, Suspense, useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { AccountCard } from '@/components/account-card';
import { AccountActions, AccountMenu } from '@/components/accounts/account-actions';
import { AccountForm, ResetBalanceSheet } from '@/components/lazy-panels';
import { LinkedCards } from '@/components/accounts/linked-cards';
import { LargeTitleHeader } from '@/components/page-header';
import { CardSkeleton, EmptyState, ErrorState, LoadingList } from '@/components/states';
import { TransactionRow } from '@/components/transaction-row';
import { Button, buttonVariants } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { GroupHeading } from '@/components/ui/grouped-list';
import { Card, Skeleton } from '@/components/ui/misc';
import {
  useAccounts,
  useAccountTrend,
  useCategories,
  useSetAccountClosed,
  useTransactions,
  type AccountWithBalance,
} from '@/data';
import { accountLinks, latestMonth } from '@/lib/accounts';
import { shortDate } from '@/lib/dates';
import { useLayout } from '@/lib/layout';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';
import { cn } from '@/lib/utils';

const AccountTrendChart = lazy(() => import('@/components/account-trend-chart'));
// Without its chunk the page shows the balance and its entries, not an error.
const OwedActions = lazy<React.ComponentType<{ account: AccountWithBalance }>>(() =>
  import('@/components/accounts/owed-actions').catch(() => ({ default: () => null })),
);

/** How many of the account's latest transactions the page lists. */
const RECENT = 10;

export function AccountPage() {
  const { id = '' } = useParams();
  const accounts = useAccounts();
  const account = accounts.data?.find((a) => a.id === id);
  // The Mac shows the page beside the Accounts list (U10.3): an h2 in a named pane, no Back.
  const pane = useLayout().layout === 'desktop';
  const header = (title: string) => <AccountHeader title={title} pane={pane} />;

  if (accounts.isPending)
    return (
      <div>
        {header('Account')}
        <LoadingList rows={5} />
      </div>
    );
  if (accounts.isLoadingError)
    return (
      <div>
        {header('Account')}
        <ErrorState error={accounts.error} onRetry={() => accounts.refetch()} />
      </div>
    );
  if (!account)
    return (
      <div>
        {header('Account')}
        <EmptyState
          icon={<WalletIcon className="size-6" />}
          title="Account not found"
          action={
            <Link to="/accounts" className={buttonVariants({ variant: 'outline' })}>
              Back to Accounts
            </Link>
          }
        >
          It may have been removed, or the link is wrong.
        </EmptyState>
      </div>
    );
  return <AccountView key={account.id} account={account} pane={pane} />;
}

/**
 * The page's title: the large title with Back to Accounts on phones and tablets; on the Mac a
 * pane heading (`h2`) beside the list, whose own `h1` is "Accounts".
 */
function AccountHeader({
  title,
  pane,
  actions,
}: {
  title: string;
  pane: boolean;
  actions?: React.ReactNode;
}) {
  if (!pane) return <LargeTitleHeader title={title} back="/accounts" actions={actions} />;
  return (
    <header className="flex min-h-11 items-center gap-2 pb-3">
      <h2 id={PANE_TITLE} className="min-w-0 flex-1 truncate text-title font-semibold">
        {title}
      </h2>
      {actions}
    </header>
  );
}

const PANE_TITLE = 'account-pane-title';

function AccountView({ account, pane }: { account: AccountWithBalance; pane: boolean }) {
  const [params, update] = useUrlParams();
  const setClosed = useSetAccountClosed();
  const [confirmClose, setConfirmClose] = useState(false);
  // Edit and Reset balance mount afresh for each opening (their `dirty` compares with that).
  const [opening, setOpening] = useState(0);
  const editing = params.get('edit') === '1';
  const valuing =
    params.get('value') === '1' && !account.hideBalance && account.status === 'active';
  const setParam = (key: 'edit' | 'value', open: boolean) => {
    if (open) setOpening((n) => n + 1);
    update((p) => setOrDelete(p, key, open ? '1' : null));
  };
  const active = account.status === 'active';
  const owed = account.type === 'lent';

  async function toggleClosed(closed: boolean) {
    try {
      await setClosed.mutateAsync({ id: account.id, closed, closedOn: todayLocal() });
      toast.success(closed ? `${account.name} closed` : `${account.name} reopened`);
      setConfirmClose(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the account');
    }
  }

  return (
    <section
      aria-labelledby={pane ? PANE_TITLE : undefined}
      data-testid={pane ? 'account-pane' : undefined}
    >
      <AccountHeader
        title={account.name}
        pane={pane}
        actions={
          <AccountMenu
            active={active}
            onEdit={() => setParam('edit', true)}
            onResetBalance={
              owed && active && !account.hideBalance ? () => setParam('value', true) : undefined
            }
            onClose={() => setConfirmClose(true)}
          />
        }
      />

      <div className="flex flex-col gap-6 pb-4">
        <div className="flex flex-col gap-3">
          <AccountCard account={account} density="hero" />
          {active ? (
            account.hideBalance ? null : owed ? (
              <Suspense
                fallback={
                  <Skeleton
                    className={cn(
                      'rounded-2xl pointer-fine:h-9',
                      account.balance > 0 ? 'h-34 sm:h-16' : 'h-16',
                    )}
                  />
                }
              >
                <OwedActions account={account} />
              </Suspense>
            ) : (
              <AccountActions account={account} onResetBalance={() => setParam('value', true)} />
            )
          ) : (
            <div
              role="status"
              data-testid="account-closed"
              className="flex items-center gap-3 rounded-2xl bg-card px-4 py-3"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {account.closedOn ? `Closed on ${shortDate(account.closedOn)}` : 'Closed'}
                </span>
                <span className="block text-subhead text-muted-foreground">
                  Its transactions stay in your history.
                </span>
              </span>
              <Button
                variant="outline"
                disabled={setClosed.isPending}
                onClick={() => void toggleClosed(false)}
              >
                Reopen account
              </Button>
            </div>
          )}
        </div>

        {account.hideBalance ? null : <Trend account={account} />}

        {account.cards.length > 0 ? (
          <LinkedCards account={account} onEdit={() => setParam('edit', true)} />
        ) : null}

        <Recent account={account} />
      </div>

      <AccountForm
        key={`edit-${opening}`}
        account={account}
        open={editing}
        onOpenChange={(open) => setParam('edit', open)}
      />
      {account.hideBalance ? null : (
        <ResetBalanceSheet
          key={`value-${opening}`}
          account={account}
          open={valuing}
          onOpenChange={(open) => setParam('value', open)}
        />
      )}
      <Confirm
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title={`Close ${account.name}?`}
        description="It will be hidden from your active accounts and from Add. Its history stays, and you can reopen it at any time."
        confirmLabel="Close account"
        destructive
        pending={setClosed.isPending}
        onConfirm={() => void toggleClosed(true)}
      />
    </section>
  );
}

/** Balance at month-end: the last 12 months, the chart loaded on its own (Recharts). */
function Trend({ account }: { account: AccountWithBalance }) {
  const trend = useAccountTrend(account.id);
  if (trend.isPending) return <CardSkeleton className="h-64" />;
  if (trend.isLoadingError)
    return <ErrorState error={trend.error} onRetry={() => trend.refetch()} />;
  if (!trend.data) return null;
  return (
    <Suspense fallback={<CardSkeleton className="h-64" />}>
      <AccountTrendChart
        points={trend.data.points}
        currency={trend.data.currency}
        isCard={account.type === 'credit_card'}
        isOwed={account.type === 'lent'}
      />
    </Suspense>
  );
}

/** The account's latest transactions, any month; See all opens the list on its latest month. */
function Recent({ account }: { account: AccountWithBalance }) {
  const recent = useTransactions({ accountId: account.id, limit: RECENT });
  const accounts = useAccounts();
  const categories = useCategories();
  const links = accountLinks(account);
  const rows = recent.data ?? [];
  return (
    <section aria-labelledby="account-recent" className="flex flex-col gap-1.5">
      <GroupHeading
        id="account-recent"
        title="Recent"
        action={
          rows.length > 0 ? (
            <Link
              to={links.all(latestMonth(rows))}
              className="flex min-h-11 items-center text-subhead text-primary pointer-fine:min-h-8"
            >
              See all
            </Link>
          ) : null
        }
      />
      {recent.isPending ? (
        <LoadingList rows={3} />
      ) : recent.isLoadingError ? (
        <ErrorState error={recent.error} onRetry={() => recent.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No transactions yet"
          action={
            account.status === 'active' && !account.hideBalance && account.type !== 'lent' ? (
              <Link to={links.add} className={buttonVariants({ variant: 'outline' })}>
                Add a transaction
              </Link>
            ) : null
          }
        />
      ) : (
        <Card className="p-1">
          {rows.map((t) => (
            <TransactionRow
              key={t.id}
              txn={t}
              accounts={accounts.data ?? []}
              categories={categories.data ?? []}
              showDate
              pageAccountId={account.id}
            />
          ))}
        </Card>
      )}
    </section>
  );
}
