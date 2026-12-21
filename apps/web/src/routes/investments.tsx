/**
 * Investments, was Portfolio (SPEC §6.6 "Portfolio screen", v0.13; renamed in UX_PLAN U4): totals for equity, funds and everything,
 * the holdings with the sheet's columns, and allocation by asset type and sector. Figures come
 * from the API (packages/core buildPortfolio); this only lays them out.
 */
import {
  indiaToday,
  priceFreshness,
  type AllocationSlice,
  type PortfolioTotals,
  type PortfolioView,
} from '@mm/core';
import {
  AlertTriangleIcon,
  ChevronRightIcon,
  PlusIcon,
  RefreshCwIcon,
  ScaleIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ChartCard } from '@/components/charts';
import { PageHeader, SectionTitle } from '@/components/page-header';
import { InstrumentDialog } from '@/components/portfolio-dialogs';
import { WealthSegments } from '@/components/wealth-segments';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/misc';
import { startKiteCheck, usePortfolio, useUpdatePrices } from '@/data';
import { shortDate } from '@/lib/dates';
import { useMoney, useUnits } from '@/lib/format';
import { pnlClass, signedPercent, TYPE_LABEL } from '@/lib/portfolio';
import { percent } from '@/lib/report-view';
import { cn } from '@/lib/utils';

/** Portfolio totals show whole units (D2); holdings and prices stay exact. */
const WHOLE = { whole: true } as const;
const SIGNED_WHOLE = { signed: true, whole: true } as const;

type HoldingView = PortfolioView['holdings'][number];

/** Nothing held any more: no units and no pending buys. */
const soldOut = (h: HoldingView) => h.position.quantity === 0 && h.position.pendingBuys === 0;

export function InvestmentsPage() {
  const portfolio = usePortfolio();
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState<'holdings' | 'allocation'>('holdings');
  const [showArchived, setShowArchived] = useState(false);

  const header = (
    <>
      <PageHeader
        title="Investments"
        actions={
          <Button onClick={() => setAdding(true)}>
            <PlusIcon /> Add
          </Button>
        }
      />
      <WealthSegments />
    </>
  );
  const dialog = adding ? <InstrumentDialog open={adding} onOpenChange={setAdding} /> : null;

  if (portfolio.isPending)
    return (
      <div>
        {header}
        <LoadingList rows={6} />
      </div>
    );
  if (portfolio.isError)
    return (
      <div>
        {header}
        <ErrorState error={portfolio.error} onRetry={() => portfolio.refetch()} />
      </div>
    );

  const p = portfolio.data;
  if (p.holdings.length === 0)
    return (
      <div>
        {header}
        <EmptyState
          title="No investments yet"
          action={<Button onClick={() => setAdding(true)}>Add instrument</Button>}
        >
          Add a stock or a mutual fund, or import the portfolio sheet.
        </EmptyState>
        {dialog}
      </div>
    );

  const archivedCount = p.holdings.filter((h) => h.archived).length;
  const listed = p.holdings.filter((h) => showArchived || !h.archived);
  const pendingBuys = p.holdings.reduce((n, h) => n + h.position.pendingBuys, 0);
  const issues = p.holdings.filter((h) => h.position.issues.length > 0);
  const names = new Map(p.holdings.map((h) => [h.instrumentId, h.name]));
  // PLAN 8.5: how current the held instruments' prices are (India date, Mon–Fri).
  const freshness = priceFreshness(
    p.holdings
      .filter((h) => !h.archived)
      .map((h) => ({
        instrumentId: h.instrumentId,
        held: h.position.quantity > 0,
        priceDate: h.priceDate,
      })),
    indiaToday(new Date()),
  );

  return (
    <div>
      {header}
      <Totals p={p} />
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {freshness.asOf ? (
          <span className="mr-auto text-sm text-muted-foreground" data-testid="prices-as-of">
            Prices as of {shortDate(freshness.asOf)}
          </span>
        ) : null}
        <Button variant="outline" onClick={startKiteCheck}>
          <ScaleIcon /> Check with Kite
        </Button>
        <UpdatePricesButton />
      </div>

      {p.missingPrices.length > 0 ||
      freshness.stale.length > 0 ||
      issues.length > 0 ||
      pendingBuys > 0 ? (
        <Card className="mt-3 space-y-1 p-4 text-sm" role="status" data-testid="portfolio-notes">
          {p.missingPrices.length > 0 ? (
            <p className="flex gap-2">
              <AlertTriangleIcon className="size-4 shrink-0 text-destructive" />
              No price for {p.missingPrices.map((id) => names.get(id)).join(', ')}: left out of the
              current value. Open it to enter a price.
            </p>
          ) : null}
          {freshness.stale.length > 0 ? (
            <p className="flex gap-2" data-testid="stale-prices">
              <AlertTriangleIcon className="size-4 shrink-0 text-destructive" />
              <span>
                Prices more than 3 working days old:{' '}
                {freshness.stale.map((s, i) => (
                  <span key={s.instrumentId}>
                    {i > 0 ? ', ' : null}
                    <Link to={`/investments/${s.instrumentId}`} className="underline">
                      {names.get(s.instrumentId)}
                    </Link>{' '}
                    ({shortDate(s.date)})
                  </span>
                ))}
                . Press Update prices, or open one to enter its price.
              </span>
            </p>
          ) : null}
          {issues.length > 0 ? (
            <p className="flex gap-2">
              <AlertTriangleIcon className="size-4 shrink-0 text-destructive" />
              Trades that don’t add up in {issues.map((h) => h.name).join(', ')}: add a correction.
            </p>
          ) : null}
          {pendingBuys > 0 ? (
            <p className="text-muted-foreground">
              {pendingBuys} fund {pendingBuys === 1 ? 'buy has' : 'buys have'} units pending,
              counted at cost.
            </p>
          ) : null}
        </Card>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="tablist">
        {(['holdings', 'allocation'] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            className={cn(
              'h-11 rounded-md text-sm font-medium',
              view === v ? 'bg-background shadow-sm' : 'text-muted-foreground',
            )}
            onClick={() => setView(v)}
          >
            {v === 'holdings' ? 'Holdings' : 'Allocation'}
          </button>
        ))}
      </div>

      {view === 'holdings' ? (
        <>
          {(['equity', 'mf'] as const).map((type) => (
            <HoldingsGroup
              key={type}
              title={TYPE_LABEL[type]}
              holdings={listed.filter((h) => h.type === type && !soldOut(h))}
            />
          ))}
          {listed.some(soldOut) ? (
            <details className="mt-6" data-testid="sold-holdings">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold tracking-wide text-muted-foreground uppercase">
                Sold ({listed.filter(soldOut).length})
              </summary>
              <HoldingsGroup holdings={listed.filter(soldOut)} />
            </details>
          ) : null}
          {archivedCount > 0 ? (
            <label className="mt-4 flex min-h-11 items-center gap-3 text-sm text-muted-foreground">
              <input
                type="checkbox"
                className="size-5"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
              />
              Show archived ({archivedCount})
            </label>
          ) : null}
        </>
      ) : (
        <div className="mt-4 space-y-4">
          <AllocationChart
            title="By asset type"
            slices={p.byType}
            labelOf={(k) => TYPE_LABEL[k as 'equity' | 'mf'] ?? k}
            currency={p.currency}
            testId="allocation-type"
          />
          <AllocationChart
            title="By sector or fund category"
            slices={p.bySector}
            labelOf={(k) => k}
            currency={p.currency}
            testId="allocation-sector"
          />
        </div>
      )}
      {dialog}
    </div>
  );
}

const JOB_LABEL: Record<string, string> = {
  'stock-prices': 'Stock prices',
  'mf-navs': 'Fund NAVs',
};

/**
 * Update prices (SPEC §6.6, v0.16): fetches the latest stock prices and fund NAVs now. There is no
 * scheduled price job; each run is also listed on System status.
 */
function UpdatePricesButton() {
  const update = useUpdatePrices();
  async function run() {
    try {
      const runs = await update.mutateAsync();
      if (runs.every((r) => r.status === 'success')) {
        toast.success('Prices updated', { description: runs.map((r) => r.message).join(' ') });
        return;
      }
      for (const r of runs) {
        const label = JOB_LABEL[r.job] ?? r.job;
        if (r.status === 'success') toast.success(`${label} updated`, { description: r.message });
        else toast.error(`${label} failed: ${r.message ?? 'unknown error'}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update prices');
    }
  }
  return (
    <Button variant="outline" onClick={run} disabled={update.isPending}>
      <RefreshCwIcon className={cn(update.isPending && 'animate-spin')} />
      {update.isPending ? 'Updating…' : 'Update prices'}
    </Button>
  );
}

function Totals({ p }: { p: PortfolioView }) {
  const money = useMoney();
  const all = p.totals.all;
  return (
    <div className="space-y-3">
      <Card className="p-4" data-testid="portfolio-total">
        <p className="text-sm text-muted-foreground">Current value</p>
        <p className="text-3xl font-semibold whitespace-nowrap tabular-nums">
          {money(all.currentValue, p.currency, WHOLE)}
          {all.complete ? null : <span className="text-base text-muted-foreground"> +?</span>}
        </p>
        <TotalsLine t={all} currency={p.currency} />
      </Card>
      <div className="grid grid-cols-2 gap-3">
        {(['equity', 'mf'] as const).map((type) => (
          <Card key={type} className="p-4" data-testid={`portfolio-total-${type}`}>
            <p className="text-sm text-muted-foreground">{TYPE_LABEL[type]}</p>
            <p className="text-lg font-semibold whitespace-nowrap tabular-nums">
              {money(p.totals[type].currentValue, p.currency, WHOLE)}
            </p>
            <TotalsLine t={p.totals[type]} currency={p.currency} compact />
          </Card>
        ))}
      </div>
    </div>
  );
}

function TotalsLine({
  t,
  currency,
  compact = false,
}: {
  t: PortfolioTotals;
  currency: string;
  compact?: boolean;
}) {
  const money = useMoney();
  return (
    <dl
      className={cn(
        'mt-2 grid gap-x-4 gap-y-1 text-sm',
        compact ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-4',
      )}
    >
      <div>
        <dt className="text-muted-foreground">Invested</dt>
        <dd className="whitespace-nowrap tabular-nums">{money(t.invested, currency, WHOLE)}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">P&amp;L</dt>
        <dd className={cn('whitespace-nowrap tabular-nums', pnlClass(t.unrealizedPnl))}>
          {money(t.unrealizedPnl, currency, SIGNED_WHOLE)} ({signedPercent(t.growthBp)})
        </dd>
      </div>
      {compact ? null : (
        <>
          <div>
            <dt className="text-muted-foreground">Realized</dt>
            <dd className={cn('whitespace-nowrap tabular-nums', pnlClass(t.realizedPnl))}>
              {money(t.realizedPnl, currency, SIGNED_WHOLE)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Charges</dt>
            <dd className="whitespace-nowrap tabular-nums">{money(t.charges, currency, WHOLE)}</dd>
          </div>
        </>
      )}
    </dl>
  );
}

function HoldingsGroup({ title, holdings }: { title?: string; holdings: HoldingView[] }) {
  const money = useMoney();
  const units = useUnits();
  if (holdings.length === 0) return null;
  const sorted = [...holdings].sort(
    (a, b) => (b.valuation.currentValue ?? 0) - (a.valuation.currentValue ?? 0),
  );
  const platforms = (h: HoldingView) =>
    h.folios.filter(
      (f) => f.position.quantity > 0 || f.position.pendingBuys > 0 || h.folios.length === 1,
    );

  return (
    <section aria-label={title}>
      {title ? <SectionTitle>{title}</SectionTitle> : null}
      {/* Phone and narrow windows: one row per holding. */}
      <Card className="divide-y lg:hidden">
        {sorted.map((h) => (
          <Link
            key={h.instrumentId}
            to={`/investments/${h.instrumentId}`}
            className="flex min-h-16 items-center gap-3 px-4 py-2 hover:bg-accent/60"
            data-testid="holding-row"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{h.name}</span>
              <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                {units.quantity(h.position.quantity)} ·{' '}
                {platforms(h)
                  .map((f) => f.platform)
                  .join(', ')}
                {h.active ? null : <Badge>Inactive</Badge>}
                {h.archived ? <Badge>Archived</Badge> : null}
              </span>
            </span>
            <span className="text-right">
              <span className="block font-medium whitespace-nowrap tabular-nums">
                {h.valuation.currentValue === null
                  ? 'No price'
                  : money(h.valuation.currentValue, h.currency)}
              </span>
              <span
                className={cn(
                  'block text-xs whitespace-nowrap tabular-nums',
                  pnlClass(h.valuation.unrealizedPnl),
                )}
              >
                {h.valuation.unrealizedPnl === null
                  ? '–'
                  : `${money(h.valuation.unrealizedPnl, h.currency, { signed: true })} · ${signedPercent(h.valuation.growthBp)}`}
              </span>
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        ))}
      </Card>
      {/* Wide screens: the sheet's columns. */}
      <Card className="hidden overflow-x-auto lg:block">
        <table className="w-full text-sm" data-testid="holdings-table">
          <thead className="text-left text-xs whitespace-nowrap text-muted-foreground">
            <tr className="border-b">
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Sector</th>
              <th className="px-3 py-2 text-right font-medium">Qty</th>
              <th className="px-3 py-2 text-right font-medium">Avg price</th>
              <th className="px-3 py-2 text-right font-medium">Invested</th>
              <th className="px-3 py-2 text-right font-medium">Price</th>
              <th className="px-3 py-2 text-right font-medium">Value</th>
              <th className="px-3 py-2 text-right font-medium">P&amp;L</th>
              <th className="px-3 py-2 text-right font-medium">Growth</th>
              <th
                className="px-3 py-2 text-right font-medium"
                title="Share of the asset type (current / invested)"
              >
                Of type
              </th>
              <th
                className="px-3 py-2 text-right font-medium"
                title="Share of the portfolio (current / invested)"
              >
                Of all
              </th>
            </tr>
          </thead>
          <tbody className="divide-y tabular-nums [&_td:not(:first-child)]:whitespace-nowrap">
            {sorted.map((h) => (
              <tr key={h.instrumentId} className="hover:bg-accent/60">
                <td className="min-w-40 px-3 py-2">
                  <Link
                    to={`/investments/${h.instrumentId}`}
                    className="font-medium hover:underline"
                  >
                    {h.name}
                  </Link>
                  <span className="ml-1 inline-flex gap-1">
                    {h.active ? null : <Badge>Inactive</Badge>}
                    {h.archived ? <Badge>Archived</Badge> : null}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {platforms(h)
                      .map((f) => f.platform)
                      .join(', ')}
                  </span>
                </td>
                <td className="px-3 py-2 text-muted-foreground">{h.sector ?? '–'}</td>
                <td className="px-3 py-2 text-right">
                  {units.quantity(h.position.quantity)}
                  {h.position.pendingBuys > 0 ? (
                    <span className="block text-xs text-muted-foreground">+ pending</span>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-right">
                  {h.valuation.averagePrice === null
                    ? '–'
                    : units.price(h.valuation.averagePrice, h.currency)}
                </td>
                <td className="px-3 py-2 text-right">{money(h.valuation.invested, h.currency)}</td>
                <td className="px-3 py-2 text-right">
                  {h.price === null ? 'No price' : units.price(h.price, h.currency)}
                  {h.priceDate ? (
                    <span className="block text-xs text-muted-foreground">
                      {shortDate(h.priceDate)}
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-right">
                  {h.valuation.currentValue === null
                    ? '–'
                    : money(h.valuation.currentValue, h.currency)}
                </td>
                <td className={cn('px-3 py-2 text-right', pnlClass(h.valuation.unrealizedPnl))}>
                  {h.valuation.unrealizedPnl === null
                    ? '–'
                    : money(h.valuation.unrealizedPnl, h.currency, { signed: true })}
                </td>
                <td className={cn('px-3 py-2 text-right', pnlClass(h.valuation.unrealizedPnl))}>
                  {signedPercent(h.valuation.growthBp)}
                </td>
                <td className="px-3 py-2 text-right">
                  {percent(h.shares.currentOfTypeBp)}
                  <span className="block text-xs text-muted-foreground">
                    {percent(h.shares.investedOfTypeBp)}
                  </span>
                </td>
                <td className="px-3 py-2 text-right">
                  {percent(h.shares.currentOfPortfolioBp)}
                  <span className="block text-xs text-muted-foreground">
                    {percent(h.shares.investedOfPortfolioBp)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  );
}

/**
 * Part of the whole as sorted horizontal bars: one series in one hue (no legend), the share
 * written beside each bar, exact figures in the hover title and the Table view.
 */
function AllocationChart({
  title,
  slices,
  labelOf,
  currency,
  testId,
}: {
  title: string;
  slices: AllocationSlice[];
  labelOf: (key: string) => string;
  currency: string;
  testId: string;
}) {
  const money = useMoney();
  const max = Math.max(1, ...slices.map((s) => s.currentShareBp ?? 0));
  return (
    <ChartCard
      title={title}
      subtitle="Share of the current value"
      testId={testId}
      table={{
        columns: ['', 'Current value', 'Share', 'Invested', 'Share'],
        rows: slices.map((s) => [
          labelOf(s.key),
          money(s.currentValue, currency),
          percent(s.currentShareBp),
          money(s.invested, currency),
          percent(s.investedShareBp),
        ]),
      }}
    >
      <ul className="space-y-2">
        {slices.map((s) => (
          <li
            key={s.key}
            className="grid grid-cols-[minmax(0,9rem)_1fr_4rem] items-center gap-2 text-sm"
            title={`${labelOf(s.key)}: ${money(s.currentValue, currency)} (${percent(s.currentShareBp)}); invested ${money(s.invested, currency)} (${percent(s.investedShareBp)})`}
          >
            <span className="truncate">{labelOf(s.key)}</span>
            <span className="h-3">
              <span
                className="block h-3 rounded-r-[4px]"
                style={{
                  width: `${((s.currentShareBp ?? 0) / max) * 100}%`,
                  minWidth: 2,
                  background: 'var(--chart-1)',
                }}
              />
            </span>
            <span className="text-right tabular-nums">{percent(s.currentShareBp)}</span>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}
