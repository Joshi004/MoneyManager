import { addMonths, currentMonth, netWorth, type CurrencyTotals } from '@mm/core';
import {
  CalendarCheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  PlusIcon,
  ReceiptIcon,
  WalletIcon,
} from 'lucide-react';
import { Fragment, useState } from 'react';
import { Link } from 'react-router';
import { InstitutionLogo } from '@/components/institution-logo';
import { SyncIndicator } from '@/components/app-status';
import { MonthPicker } from '@/components/month-picker';
import { useMonthParam } from '@/lib/use-month-param';
import { PageHeader, SectionTitle } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { TransactionRow } from '@/components/transaction-row';
import { Button } from '@/components/ui/button';
import { Card, Skeleton } from '@/components/ui/misc';
import {
  useAccounts,
  useCategories,
  useMonths,
  usePortfolio,
  useSettings,
  useSummary,
  useTransactions,
} from '@/data';
import { monthLabel } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { groupAccounts } from '@/lib/accounts';
import { ACCOUNT_GROUP_LABEL, ACCOUNT_TYPE_LABEL } from '@/lib/labels';
import { pnlClass, signedPercent } from '@/lib/portfolio';
import { cn } from '@/lib/utils';

/** Totals, net worth and the portfolio show whole units (D2); balances and rows stay exact. */
const WHOLE = { whole: true } as const;

export function HomePage() {
  const [month, setMonth] = useMonthParam();
  const summary = useSummary(month);
  const accounts = useAccounts();
  const categories = useCategories();
  const recent = useTransactions({ month, limit: 10 });
  const { data: settings } = useSettings();
  const money = useMoney();

  const base = summary.data?.baseCurrency ?? settings?.baseCurrency ?? 'INR';
  // The breakdown by original currency: base currency first, then the rest alphabetically.
  const totals = [...(summary.data?.totals ?? [])].sort(
    (a, b) =>
      Number(b.currency === base) - Number(a.currency === base) ||
      a.currency.localeCompare(b.currency),
  );
  const baseTotals = summary.data?.base;
  const unconverted = summary.data?.unconvertedCount ?? 0;
  const activeAccounts = (accounts.data ?? []).filter(
    (a) => a.status === 'active' && !a.hideBalance,
  );
  const [showCurrencies, setShowCurrencies] = useState(false);

  return (
    <div>
      <PageHeader title="Home" actions={<SyncIndicator />} />
      <CloseMonthPrompt />
      <MonthPicker month={month} onChange={setMonth} />

      {/* Month totals in the base currency (SPEC §6.3), with the per-currency breakdown. */}
      <SectionTitle>This month</SectionTitle>
      {summary.isPending ? (
        <Skeleton className="h-28 w-full" />
      ) : summary.isLoadingError ? (
        <ErrorState error={summary.error} onRetry={() => summary.refetch()} />
      ) : totals.length === 0 || !baseTotals ? (
        <EmptyState
          icon={<ReceiptIcon className="size-6" />}
          title="No income or spending this month"
        >
          Transfers like card payments don't count as spending.
        </EmptyState>
      ) : (
        <div className="space-y-3">
          <TotalsCard totals={baseTotals} label={`Totals in ${base}`} />
          {unconverted > 0 ? (
            <p className="rounded-lg bg-secondary px-3 py-2 text-sm text-muted-foreground">
              {unconverted === 1 ? '1 transaction' : `${unconverted} transactions`} in another
              currency {unconverted === 1 ? 'was' : 'were'} saved before exchange rates existed and{' '}
              {unconverted === 1 ? "isn't" : "aren't"} in these totals. Open and save{' '}
              {unconverted === 1 ? 'it' : 'each one'} to value it at an exchange rate.
            </p>
          ) : null}
          {totals.length > 1 || (totals[0] && totals[0].currency !== base) ? (
            <>
              <button
                type="button"
                aria-expanded={showCurrencies}
                onClick={() => setShowCurrencies((v) => !v)}
                className="flex min-h-11 cursor-pointer items-center gap-1 text-sm text-primary"
              >
                By currency
                <ChevronDownIcon
                  className={cn('size-4 transition-transform', showCurrencies && 'rotate-180')}
                />
              </button>
              {showCurrencies ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {totals.map((t) => (
                    <TotalsCard key={t.currency} totals={t} label={`${t.currency} totals`} />
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      )}

      {baseTotals && baseTotals.spendingByCategory.length > 0 ? (
        <>
          <SectionTitle
            action={
              <Link to="/reports" className="flex min-h-11 items-center text-sm text-primary">
                Trends
              </Link>
            }
          >
            Spending by category
          </SectionTitle>
          <CategoryBreakdown totals={baseTotals} month={month} />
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
        <Card className="divide-y overflow-hidden">
          {groupAccounts(activeAccounts).map((g) => (
            <Fragment key={g.type}>
              <div
                className="flex items-center justify-between gap-3 bg-muted/50 px-4 py-1.5 text-xs font-semibold tracking-wide text-muted-foreground"
                data-testid={`home-group-${g.type}`}
              >
                <span className="uppercase">{ACCOUNT_GROUP_LABEL[g.type]}</span>
                {g.totalBase === null ? null : (
                  <span className="whitespace-nowrap tabular-nums">
                    {money(g.totalBase, base, WHOLE)}
                  </span>
                )}
              </div>
              {g.accounts.map((a) => (
                <Link
                  key={a.id}
                  to={`/transactions?accountId=${a.id}${month ? `&month=${month}` : ''}`}
                  className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-accent/60"
                >
                  <InstitutionLogo account={a} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{a.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {ACCOUNT_TYPE_LABEL[a.type]}
                      {a.last4 ? ` ·· ${a.last4}` : ''}
                    </span>
                  </span>
                  <span className="text-right tabular-nums">
                    <span className={cn('block font-medium', a.balance < 0 && 'text-destructive')}>
                      {money(a.balance, a.currency)}
                    </span>
                    {a.currency !== base && a.baseBalance != null ? (
                      <span className="block text-xs text-muted-foreground">
                        ≈ {money(a.baseBalance, base)}
                      </span>
                    ) : null}
                  </span>
                </Link>
              ))}
            </Fragment>
          ))}
        </Card>
      )}

      <NetWorthCard base={base} />
      <PortfolioCard />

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

/** Spending and income for one currency (the base totals, or one original currency). */
/** "November 2026 isn't closed yet": shown while last month is open (SPEC §6.4). */
function CloseMonthPrompt() {
  const months = useMonths();
  const last = addMonths(currentMonth(), -1);
  const item = months.data?.find((m) => m.month === last);
  if (item?.status !== 'open') return null;
  return (
    <Card className="mb-3 flex items-center gap-3 p-3" data-testid="close-month-prompt">
      <CalendarCheckIcon className="size-5 shrink-0 text-muted-foreground" />
      <span className="flex-1 text-sm">{monthLabel(last)} isn't closed yet.</span>
      <Button asChild size="sm">
        <Link to={`/months/${last}/close`}>Close month</Link>
      </Button>
    </Card>
  );
}

function TotalsCard({ totals: t, label }: { totals: CurrencyTotals; label: string }) {
  const money = useMoney();
  return (
    <Card aria-label={label} className="p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <div>
          <p className="text-sm text-muted-foreground">Spending</p>
          <p className="text-2xl font-semibold whitespace-nowrap tabular-nums">
            {money(t.spending, t.currency, WHOLE)}
          </p>
          {t.refunds > 0 ? (
            <p className="text-xs text-muted-foreground">
              after {money(t.refunds, t.currency, WHOLE)} refunds
            </p>
          ) : null}
        </div>
        <div>
          <p className="text-sm text-muted-foreground">Income</p>
          <p className="text-2xl font-semibold whitespace-nowrap text-income-strong tabular-nums">
            {money(t.income, t.currency, WHOLE)}
          </p>
        </div>
      </div>
    </Card>
  );
}

function CategoryBreakdown({ totals, month }: { totals: CurrencyTotals; month: string }) {
  const money = useMoney();
  const max = Math.max(...totals.spendingByCategory.map((c) => c.amount), 1);
  return (
    <Card className="p-4">
      <ul className="space-y-3">
        {totals.spendingByCategory.map((c) => (
          <li key={c.categoryId ?? 'none'}>
            <Link
              to={`/transactions?month=${month}${c.categoryId ? `&categoryId=${c.categoryId}` : ''}`}
              className="block rounded-md hover:opacity-80"
            >
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate">{c.name}</span>
                <span className="font-medium whitespace-nowrap tabular-nums">
                  {money(c.amount, totals.currency, WHOLE)}
                </span>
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

/** The portfolio at a glance (SPEC v0.13): shown once there are investments; opens Portfolio. */
/** Net worth (SPEC §6.6, v0.21): cash + the portfolio + other assets, at current rates and prices. */
function NetWorthCard({ base }: { base: string }) {
  const accounts = useAccounts();
  const portfolio = usePortfolio();
  const money = useMoney();
  if (!accounts.data || !portfolio.data) return null;
  const p = portfolio.data;
  const w = netWorth(accounts.data, base, p.totals.all.currentValue);
  const line = (label: string, value: number) => (
    <div className="flex justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="whitespace-nowrap tabular-nums">{money(value, base, WHOLE)}</span>
    </div>
  );
  return (
    <>
      <SectionTitle>Net worth</SectionTitle>
      <Card className="space-y-2 p-4" data-testid="net-worth">
        <div
          className="text-2xl font-semibold whitespace-nowrap tabular-nums"
          data-testid="net-worth-total"
        >
          {money(w.total, base, WHOLE)}
        </div>
        <div className="space-y-1 text-sm">
          {line('Cash', w.cash)}
          {line('Investments', w.investments)}
          {w.other !== 0 ? line('Other assets', w.other) : null}
        </div>
        {!p.totals.all.complete || w.unconverted.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            {!p.totals.all.complete ? 'Holdings without a price are left out. ' : ''}
            {w.unconverted.length > 0
              ? `${w.unconverted.length} ${w.unconverted.length === 1 ? 'account has' : 'accounts have'} no exchange rate yet.`
              : ''}
          </p>
        ) : null}
      </Card>
    </>
  );
}

function PortfolioCard() {
  const portfolio = usePortfolio();
  const money = useMoney();
  const p = portfolio.data;
  if (!p || p.holdings.every((h) => h.archived)) return null;
  const all = p.totals.all;
  return (
    <>
      <SectionTitle>Investments</SectionTitle>
      <Link to="/portfolio" className="block" data-testid="home-portfolio">
        <Card className="flex min-h-16 items-center gap-3 p-4 hover:bg-accent/60">
          <span className="flex-1">
            <span className="block text-sm text-muted-foreground">
              Portfolio · invested {money(all.invested, p.currency, WHOLE)}
            </span>
            <span className="block text-xl font-semibold whitespace-nowrap tabular-nums">
              {money(all.currentValue, p.currency, WHOLE)}
            </span>
          </span>
          <span
            className={cn(
              'text-right text-sm whitespace-nowrap tabular-nums',
              pnlClass(all.unrealizedPnl),
            )}
          >
            {money(all.unrealizedPnl, p.currency, { signed: true, whole: true })}
            <span className="block">{signedPercent(all.growthBp)}</span>
          </span>
          <ChevronRightIcon className="size-4 text-muted-foreground" />
        </Card>
      </Link>
    </>
  );
}
