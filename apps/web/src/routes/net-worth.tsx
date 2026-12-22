import { netWorth } from '@mm/core';
import { ChevronRightIcon, PlusIcon, WalletIcon } from 'lucide-react';
import { Link } from 'react-router';
import { AccountCard } from '@/components/account-card';
import { GroupSubtotal } from '@/components/accounts/group-subtotal';
import { LargeTitleHeader, SectionTitle } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { GroupedList, GroupHeading } from '@/components/ui/grouped-list';
import { Card } from '@/components/ui/misc';
import { WealthSegments } from '@/components/wealth-segments';
import { useAccounts, usePortfolio, useSettings } from '@/data';
import { groupAccounts } from '@/lib/accounts';
import { useMoney } from '@/lib/format';
import { ACCOUNT_GROUP_LABEL } from '@/lib/labels';
import { pnlClass, signedPercent } from '@/lib/portfolio';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';

/** Totals, net worth and the portfolio show whole units (D2); balances stay exact. */
const WHOLE = { whole: true } as const;

/**
 * Net worth (UX_PLAN U4.7): what used to sit on Home below the month (net worth, the balances
 * by account type and the investments card), moved as it was. U11 redesigns the page. The
 * balances are account cards (U10): rows on phones, a grid of tiles from 640 px, each opening the
 * account's page.
 */
export function NetWorthPage() {
  const accounts = useAccounts();
  const { data: settings } = useSettings();
  const base = settings?.baseCurrency ?? 'INR';
  const wide = useMediaQuery('(min-width: 640px)');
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
        <div className="flex flex-col gap-5">
          {groupAccounts(activeAccounts).map((g) => (
            <section
              key={g.type}
              aria-labelledby={`net-worth-group-${g.type}`}
              className="flex flex-col gap-1.5"
            >
              <div data-testid={`home-group-${g.type}`}>
                <GroupHeading
                  id={`net-worth-group-${g.type}`}
                  title={ACCOUNT_GROUP_LABEL[g.type]}
                  action={<GroupSubtotal group={g} base={base} />}
                />
              </div>
              {wide ? (
                <div className="grid grid-cols-2 gap-3">
                  {g.accounts.map((a) => (
                    <AccountCard
                      key={a.id}
                      account={a}
                      density="tile"
                      base={base}
                      to={`/accounts/${a.id}`}
                    />
                  ))}
                </div>
              ) : (
                <GroupedList>
                  {g.accounts.map((a) => (
                    <AccountCard key={a.id} account={a} base={base} to={`/accounts/${a.id}`} />
                  ))}
                </GroupedList>
              )}
            </section>
          ))}
        </div>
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
