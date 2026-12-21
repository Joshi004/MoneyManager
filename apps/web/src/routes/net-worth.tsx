import { netWorth } from '@mm/core';
import { ChevronRightIcon, PlusIcon, WalletIcon } from 'lucide-react';
import { Fragment } from 'react';
import { Link } from 'react-router';
import { InstitutionLogo } from '@/components/institution-logo';
import { LargeTitleHeader, SectionTitle } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { WealthSegments } from '@/components/wealth-segments';
import { useAccounts, usePortfolio, useSettings } from '@/data';
import { groupAccounts } from '@/lib/accounts';
import { useMoney } from '@/lib/format';
import { ACCOUNT_GROUP_LABEL, ACCOUNT_TYPE_LABEL } from '@/lib/labels';
import { pnlClass, signedPercent } from '@/lib/portfolio';
import { cn } from '@/lib/utils';

/** Totals, net worth and the portfolio show whole units (D2); balances stay exact. */
const WHOLE = { whole: true } as const;

/**
 * Net worth (UX_PLAN U4.7): what used to sit on Home below the month (net worth, the balances
 * by account type and the investments card), moved as it was. U11 redesigns the page.
 */
export function NetWorthPage() {
  const accounts = useAccounts();
  const { data: settings } = useSettings();
  const money = useMoney();
  const base = settings?.baseCurrency ?? 'INR';
  const activeAccounts = (accounts.data ?? []).filter(
    (a) => a.status === 'active' && !a.hideBalance,
  );

  return (
    <div>
      <LargeTitleHeader title="Net worth" />
      <WealthSegments />

      <NetWorthCard base={base} />
      <PortfolioCard />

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
                  to={`/transactions?accountId=${a.id}`}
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
    </div>
  );
}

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
    <Card className="space-y-2 p-4" data-testid="net-worth">
      <p className="text-sm text-muted-foreground">Net worth</p>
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
  );
}

/** The portfolio at a glance (SPEC v0.13): shown once there are investments; opens Investments. */
function PortfolioCard() {
  const portfolio = usePortfolio();
  const money = useMoney();
  const p = portfolio.data;
  if (!p || p.holdings.every((h) => h.archived)) return null;
  const all = p.totals.all;
  return (
    <>
      <SectionTitle>Investments</SectionTitle>
      <Link to="/investments" className="block" data-testid="home-portfolio">
        <Card className="flex min-h-16 items-center gap-3 p-4 hover:bg-accent/60">
          <span className="flex-1">
            <span className="block text-sm text-muted-foreground">
              Stocks and funds · invested {money(all.invested, p.currency, WHOLE)}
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
