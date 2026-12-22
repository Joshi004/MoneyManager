import { clsx } from 'clsx';
import type { PortfolioPeriods, PortfolioTotals } from '@mm/core';
import { AlertTriangleIcon, ChevronRightIcon, RefreshCwIcon, ScaleIcon } from 'lucide-react';
import type * as React from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { startKiteCheck } from '@/data';
import { useMoney } from '@/lib/format';
import { dayMonth } from '@/lib/net-worth';
import { plural, signedPercent, type HoldingView } from '@/lib/portfolio';
import { useRunPriceUpdate } from '@/lib/use-price-update';
import { PnlText } from './price-flag';

export interface HeaderFigures {
  totals: PortfolioTotals;
  currency: string;
  /** The reference month-end, "30 Nov"; null without one (the line is left out). */
  since: string | null;
  periods: PortfolioPeriods | null;
}

/** "≈" before a figure that rests on an estimate or a partial sum. */
function Approx({ on }: { on: boolean }) {
  return on ? <span className="text-[0.75em] font-normal text-muted-foreground">≈ </span> : null;
}

/**
 * The segment's figures (UX_PLAN U12.2, SPEC §6.6): current value, invested, unrealised P&L,
 * since month-end and realised P&L for the financial year. The phone stacks them under the
 * value; the Mac lays them out in one row. The realised figure opens the Realised P&L sheet.
 */
export function InvestmentsFigures({
  figures,
  wide,
  onRealised,
}: {
  figures: HeaderFigures;
  wide: boolean;
  onRealised: () => void;
}) {
  const money = useMoney();
  const { totals: t, currency, since, periods } = figures;
  const showSince = since !== null && t.sinceMonthEnd !== null;
  const sinceFigure = showSince ? (
    <span data-testid="since-month-end">
      <Approx on={!t.sinceMonthEndComplete} />
      <PnlText minor={t.sinceMonthEnd} currency={currency} whole />
      {wide ? null : <span className="text-muted-foreground"> since {since}</span>}
      {t.sinceMonthEndComplete ? null : <span className="text-muted-foreground"> · partial</span>}
    </span>
  ) : null;
  const realised = periods ? t.realizedFy : t.realizedPnl;
  const realisedLabel = periods
    ? wide
      ? `Realised ${periods.fy.label}`
      : 'Realised this FY'
    : 'Realised';

  if (wide)
    return (
      <Card
        className="grid grid-cols-[1.3fr_repeat(4,minmax(0,1fr))] divide-x p-0"
        data-testid="portfolio-total"
      >
        <Cell label="Current value">
          <span className="text-title font-semibold whitespace-nowrap tabular-nums">
            <Approx on={!t.complete} />
            {money(t.currentValue, currency, { whole: true })}
          </span>
        </Cell>
        <Cell label="Invested">
          <span className="text-headline whitespace-nowrap tabular-nums">
            {money(t.invested, currency, { whole: true })}
          </span>
        </Cell>
        <Cell label="Unrealised P&L">
          <PnlText minor={t.unrealizedPnl} currency={currency} whole className="text-headline" />
          <span className="block text-footnote text-muted-foreground">
            {signedPercent(t.growthBp)}
          </span>
        </Cell>
        <Cell label={since ? `Since ${since}` : 'Since month-end'}>
          {sinceFigure ? (
            <span className="text-headline">{sinceFigure}</span>
          ) : (
            <span className="text-footnote text-muted-foreground">No month-end prices yet</span>
          )}
        </Cell>
        <Cell label={realisedLabel}>
          <button
            type="button"
            onClick={onRealised}
            data-testid="realised-fy"
            aria-haspopup="dialog"
            className="-mx-1.5 cursor-pointer rounded-md px-1.5 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <span className="sr-only">{realisedLabel} </span>
            <PnlText minor={realised} currency={currency} whole className="text-headline" />
          </button>
          {periods ? (
            <span className="block text-footnote whitespace-nowrap text-muted-foreground">
              {periods.ytd.label}{' '}
              {money(t.realizedYtd ?? 0, currency, { signed: true, whole: true })} · All time{' '}
              {money(t.realizedPnl, currency, { signed: true, whole: true })}
            </span>
          ) : null}
        </Cell>
      </Card>
    );

  return (
    <div className="flex flex-col gap-1 px-1 pb-2" data-testid="portfolio-total">
      <p className="text-footnote text-muted-foreground">Current value</p>
      <p className="text-[2.25rem] leading-tight font-bold tracking-tight whitespace-nowrap tabular-nums">
        <Approx on={!t.complete} />
        {money(t.currentValue, currency, { whole: true })}
      </p>
      <p className="text-subhead">
        <span className="text-muted-foreground">Invested </span>
        <span className="whitespace-nowrap tabular-nums">
          {money(t.invested, currency, { whole: true })}
        </span>
      </p>
      <p className="text-subhead">
        <PnlText
          minor={t.unrealizedPnl}
          currency={currency}
          whole
          percent={signedPercent(t.growthBp)}
          suffix="unrealised"
        />
      </p>
      {sinceFigure ? <p className="text-subhead">{sinceFigure}</p> : null}
      <p className="text-subhead">
        <button
          type="button"
          onClick={onRealised}
          data-testid="realised-fy"
          aria-haspopup="dialog"
          className="-mx-1 inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md px-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-fine:min-h-7"
        >
          <span className="text-muted-foreground">{realisedLabel}</span>
          <PnlText minor={realised} currency={currency} whole />
          <ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />
        </button>
      </p>
    </div>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 px-4 py-3">
      <span className="truncate text-footnote text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/**
 * Under the figures: "Prices as of 21 Dec", "⚠ 2 prices stale" (which sorts the list by price
 * date, oldest first), "1 holding estimated", and the buttons Check with Kite and Update prices.
 */
export function PricesRow({
  asOf,
  stale,
  estimated,
  onShowStale,
}: {
  asOf: string | null;
  stale: number;
  estimated: number;
  onShowStale: () => void;
}) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2 lg:mt-3">
      <p className="mr-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-subhead text-muted-foreground">
        {asOf ? <span data-testid="prices-as-of">Prices as of {dayMonth(asOf)}</span> : null}
        {stale > 0 ? (
          <button
            type="button"
            onClick={onShowStale}
            data-testid="stale-prices"
            className="-mx-1 inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md px-1 text-warning outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-fine:min-h-7"
          >
            <AlertTriangleIcon aria-hidden className="size-4" />
            {plural(stale, 'price', 'prices')} stale
          </button>
        ) : null}
        {estimated > 0 ? (
          <span data-testid="estimated-count">
            {plural(estimated, 'holding', 'holdings')} estimated
          </span>
        ) : null}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" onClick={startKiteCheck}>
          <ScaleIcon /> Check with Kite
        </Button>
        <UpdatePricesButton />
      </div>
    </div>
  );
}

/**
 * Update prices (SPEC §6.6, v0.16): fetches the latest stock prices and fund NAVs now. There is no
 * scheduled price job; each run is also listed on System status.
 */
function UpdatePricesButton() {
  const { run, pending } = useRunPriceUpdate();
  return (
    <Button variant="outline" onClick={() => void run()} disabled={pending}>
      <RefreshCwIcon className={clsx(pending && 'animate-spin')} />
      {pending ? 'Updating…' : 'Update prices'}
    </Button>
  );
}

/**
 * Needs attention (`portfolio-notes`): holdings valued at an estimate (named, with what the
 * estimate rests on), trades that don't add up, fund buys waiting for their units. Stale prices
 * are flagged on their rows instead.
 */
export function NeedsAttention({ holdings }: { holdings: readonly HoldingView[] }) {
  const estimated = holdings.filter((h) => h.priceBasis !== 'current');
  const issues = holdings.filter((h) => h.position.issues.length > 0);
  const pendingBuys = holdings.reduce((n, h) => n + h.position.pendingBuys, 0);
  if (estimated.length === 0 && issues.length === 0 && pendingBuys === 0) return null;
  const link = (h: HoldingView) => (
    <Link to={`/investments/${h.instrumentId}`} className="underline underline-offset-2">
      {h.name}
    </Link>
  );
  const join = (items: React.ReactNode[]) =>
    items.map((item, i) => (
      <span key={i}>
        {i > 0 ? ', ' : null}
        {item}
      </span>
    ));
  return (
    <Card className="mt-3 flex flex-col gap-1.5 p-4 text-subhead" data-testid="portfolio-notes">
      <h2 className="font-semibold">Needs attention</h2>
      {estimated.length > 0 ? (
        <p className="flex gap-2">
          <AlertTriangleIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>
            No current price for{' '}
            {join(
              estimated.map((h) => (
                <>
                  {link(h)} (
                  {h.priceBasis === 'cost'
                    ? 'at cost'
                    : `${h.fallbackDate ? `${dayMonth(h.fallbackDate)} ` : ''}month-end price`}
                  )
                </>
              )),
            )}
            . Update prices, or open one to enter its price.
          </span>
        </p>
      ) : null}
      {issues.length > 0 ? (
        <p className="flex gap-2">
          <AlertTriangleIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>Trades that don’t add up in {join(issues.map(link))}: add a correction.</span>
        </p>
      ) : null}
      {pendingBuys > 0 ? (
        <p className="text-muted-foreground">
          {pendingBuys} fund {pendingBuys === 1 ? 'buy has' : 'buys have'} units pending, counted at
          cost.
        </p>
      ) : null}
    </Card>
  );
}
