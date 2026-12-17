import type { CurrencyTotals } from '@mm/core';
import { PlusIcon, ReceiptIcon, WalletIcon } from 'lucide-react';
import { Link } from 'react-router';
import { SyncIndicator } from '@/components/app-status';
import { MonthPicker } from '@/components/month-picker';
import { useMonthParam } from '@/lib/use-month-param';
import { PageHeader, SectionTitle } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { TransactionRow } from '@/components/transaction-row';
import { Button } from '@/components/ui/button';
import { Card, Skeleton } from '@/components/ui/misc';
import { useAccounts, useCategories, useSettings, useSummary, useTransactions } from '@/data';
import { useMoney } from '@/lib/format';
import { ACCOUNT_TYPE_LABEL } from '@/lib/labels';
import { cn } from '@/lib/utils';

export function HomePage() {
  const [month, setMonth] = useMonthParam();
  const summary = useSummary(month);
  const accounts = useAccounts();
  const categories = useCategories();
  const recent = useTransactions({ month, limit: 10 });
  const { data: settings } = useSettings();
  const money = useMoney();

  // Base currency first, then the rest alphabetically.
  const base = settings?.baseCurrency ?? 'INR';
  const totals = [...(summary.data?.totals ?? [])].sort(
    (a, b) =>
      Number(b.currency === base) - Number(a.currency === base) ||
      a.currency.localeCompare(b.currency),
  );
  const activeAccounts = (accounts.data ?? []).filter((a) => a.status === 'active');

  return (
    <div>
      <PageHeader title="Home" actions={<SyncIndicator />} />
      <MonthPicker month={month} onChange={setMonth} />

      {/* Month totals, per currency (no conversion before Phase 3). */}
      <SectionTitle>This month</SectionTitle>
      {summary.isPending ? (
        <Skeleton className="h-28 w-full" />
      ) : summary.isLoadingError ? (
        <ErrorState error={summary.error} onRetry={() => summary.refetch()} />
      ) : totals.length === 0 ? (
        <EmptyState
          icon={<ReceiptIcon className="size-6" />}
          title="No income or spending this month"
        >
          Transfers like card payments don't count as spending.
        </EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {totals.map((t) => (
            <Card key={t.currency} aria-label={`${t.currency} totals`} className="p-4">
              <p className="text-xs font-medium text-muted-foreground">{t.currency}</p>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <div>
                  <p className="text-sm text-muted-foreground">Spending</p>
                  <p className="text-2xl font-semibold tabular-nums">
                    {money(t.spending, t.currency)}
                  </p>
                  {t.refunds > 0 ? (
                    <p className="text-xs text-muted-foreground">
                      after {money(t.refunds, t.currency)} refunds
                    </p>
                  ) : null}
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Income</p>
                  <p className="text-2xl font-semibold text-income tabular-nums">
                    {money(t.income, t.currency)}
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {totals.some((t) => t.spendingByCategory.length > 0) ? (
        <>
          <SectionTitle>Spending by category</SectionTitle>
          <div className="space-y-3">
            {totals
              .filter((t) => t.spendingByCategory.length > 0)
              .map((t) => (
                <CategoryBreakdown
                  key={t.currency}
                  totals={t}
                  month={month}
                  showCurrency={totals.length > 1}
                />
              ))}
          </div>
        </>
      ) : null}

      <SectionTitle
        action={
          <Link to="/accounts" className="text-sm text-primary">
            Manage
          </Link>
        }
      >
        Accounts
      </SectionTitle>
      {accounts.isPending ? (
        <LoadingList rows={3} />
      ) : accounts.isLoadingError ? (
        <ErrorState error={accounts.error} onRetry={() => accounts.refetch()} />
      ) : activeAccounts.length === 0 ? (
        <EmptyState
          icon={<WalletIcon className="size-6" />}
          title="No accounts yet"
          action={
            <Button asChild>
              <Link to="/accounts?new=1">
                <PlusIcon /> Add your first account
              </Link>
            </Button>
          }
        >
          Add your bank accounts, cards and wallets with their current balances.
        </EmptyState>
      ) : (
        <Card className="divide-y">
          {activeAccounts.map((a) => (
            <Link
              key={a.id}
              to={`/transactions?accountId=${a.id}${month ? `&month=${month}` : ''}`}
              className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 hover:bg-accent/60"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{a.name}</span>
                <span className="block text-sm text-muted-foreground">
                  {ACCOUNT_TYPE_LABEL[a.type]}
                  {a.last4 ? ` ·· ${a.last4}` : ''}
                </span>
              </span>
              <span className={cn('font-medium tabular-nums', a.balance < 0 && 'text-destructive')}>
                {money(a.balance, a.currency)}
              </span>
            </Link>
          ))}
        </Card>
      )}

      <SectionTitle
        action={
          <Link
            to={`/transactions${month ? `?month=${month}` : ''}`}
            className="text-sm text-primary"
          >
            See all
          </Link>
        }
      >
        Recent
      </SectionTitle>
      {recent.isPending ? (
        <LoadingList />
      ) : recent.isLoadingError ? (
        <ErrorState error={recent.error} onRetry={() => recent.refetch()} />
      ) : recent.data.length === 0 ? (
        <EmptyState title="No transactions this month" />
      ) : (
        <Card className="p-1">
          {recent.data.map((t) => (
            <TransactionRow
              key={t.id}
              txn={t}
              accounts={accounts.data ?? []}
              categories={categories.data ?? []}
            />
          ))}
        </Card>
      )}
    </div>
  );
}

function CategoryBreakdown({
  totals,
  month,
  showCurrency,
}: {
  totals: CurrencyTotals;
  month: string;
  showCurrency: boolean;
}) {
  const money = useMoney();
  const max = Math.max(...totals.spendingByCategory.map((c) => c.amount), 1);
  return (
    <Card className="p-4">
      {showCurrency ? (
        <p className="mb-2 text-xs font-medium text-muted-foreground">{totals.currency}</p>
      ) : null}
      <ul className="space-y-3">
        {totals.spendingByCategory.map((c) => (
          <li key={c.categoryId ?? 'none'}>
            <Link
              to={`/transactions?month=${month}${c.categoryId ? `&categoryId=${c.categoryId}` : ''}`}
              className="block rounded-md hover:opacity-80"
            >
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate">{c.name}</span>
                <span className="font-medium tabular-nums">{money(c.amount, totals.currency)}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.max((Math.max(c.amount, 0) / max) * 100, 2)}%` }}
                />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
