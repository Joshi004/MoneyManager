import {
  addMonths,
  bridgeFromTally,
  currentMonth,
  firstStoredMonth,
  historySeries,
  indiaToday,
  latestMonthEnd,
  netWorthComposition,
  priceFreshness,
  rangeStart,
  type BridgePart,
  type HistoryRange,
} from '@mm/core';
import { PlusIcon, WalletIcon } from 'lucide-react';
import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { NetWorthBridgeView } from '@/components/net-worth/bridge-card';
import { Composition } from '@/components/net-worth/composition';
import { NetWorthHero } from '@/components/net-worth/hero';
import { MonthSheet } from '@/components/net-worth/month-sheet';
import { MonthTable } from '@/components/net-worth/month-table';
import { BridgePartDetail } from '@/components/net-worth/part-detail';
import { LargeTitleHeader } from '@/components/page-header';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { WealthSegments } from '@/components/wealth-segments';
import { useAccounts, useMonth, useNetWorthMonths, usePortfolio, useSettings } from '@/data';
import { monthLabel } from '@/lib/dates';
import { useLayout } from '@/lib/layout';
import {
  PART_LABEL,
  asOfText,
  monthRows,
  oldestRateDate,
  parseMonth,
  parsePart,
  parseRange,
} from '@/lib/net-worth';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';

const HistoryChart = lazy(() => import('@/components/net-worth/history-chart'));

/** The history state of an entry a part's sheet was opened on (Back closes it). */
const PART_PUSHED = 'nwPartPushed';
/** The same for a month's sheet (`?month=`). */
const MONTH_PUSHED = 'nwMonthPushed';

/**
 * Net worth (SPEC §6.6 and §6.9, v0.41; UX_PLAN U11): today's figure and its change since the
 * latest stored month-end, what it's made of, and why it changed this month (a sentence and a
 * waterfall from last month-end to today, each part opening its drill at `?part=`). Phones and
 * tablets: one column. The Mac: the figure and its composition on the left, the bridge and the
 * history on the right, the month-by-month table under both. History (`?range=`) and the month
 * table open a month's waterfall at `?month=` (with its part at `&part=`). Balances by account
 * live on Accounts, the holdings on Investments.
 */
export function NetWorthPage() {
  const accounts = useAccounts();
  const portfolio = usePortfolio();
  const months = useNetWorthMonths();
  const base = useSettings().data?.baseCurrency ?? 'INR';
  const { layout } = useLayout();
  const current = currentMonth();
  const live = useMonth(current);
  const [params, update] = useUrlParams();
  const location = useLocation();
  const navigate = useNavigate();

  // `?part=`: a row of the waterfall pushes an entry, so Back closes the sheet; opened from a
  // link, closing it takes the parameter off instead.
  const part = parsePart(params.get('part'));
  const [shownPart, setShownPart] = useState<BridgePart | null>(part);
  if (part !== null && part !== shownPart) setShownPart(part);
  const openPart = (next: BridgePart) => {
    const search = new URLSearchParams(params);
    search.set('part', next);
    void navigate(
      { search: `?${search.toString()}` },
      { state: { [PART_PUSHED]: true }, preventScrollReset: true, viewTransition: false },
    );
  };
  const closePart = () => {
    const pushed = (location.state as Record<string, unknown> | null)?.[PART_PUSHED] === true;
    if (pushed) void navigate(-1);
    else update((p) => setOrDelete(p, 'part', null));
  };

  // `?month=`: a month's waterfall, opened the same way (a pushed entry Back closes); inside it a
  // part replaces the content (`&part=`, no new entry). `?range=` picks History's range.
  const items = months.data ?? [];
  const monthParam = params.get('month');
  const month = parseMonth(monthParam, items, current);
  const range = parseRange(params.get('range'));
  const openMonth = (next: string) => {
    const search = new URLSearchParams(params);
    search.set('month', next);
    search.delete('part');
    void navigate(
      { search: `?${search.toString()}` },
      { state: { [MONTH_PUSHED]: true }, preventScrollReset: true, viewTransition: false },
    );
  };
  const closeMonthSheet = () => {
    const pushed = (location.state as Record<string, unknown> | null)?.[MONTH_PUSHED] === true;
    if (pushed) void navigate(-1);
    else
      update((p) => {
        p.delete('month');
        p.delete('part');
      });
  };
  // A month that isn't one (a future month, a gap) closes itself once the list has loaded.
  const unknownMonth = months.isSuccess && monthParam !== null && month === null;
  useEffect(() => {
    if (unknownMonth)
      update((p) => {
        p.delete('month');
        p.delete('part');
      });
  }, [unknownMonth, update]);

  const header = (
    <>
      <LargeTitleHeader title="Net worth" />
      <WealthSegments />
    </>
  );

  if (accounts.isPending || portfolio.isPending) {
    return (
      <div>
        {header}
        <div className="flex flex-col gap-4">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    );
  }
  if (accounts.isLoadingError || portfolio.isLoadingError) {
    const failed = accounts.isLoadingError ? accounts : portfolio;
    return (
      <div>
        {header}
        <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />
      </div>
    );
  }

  const p = portfolio.data;
  const shown = accounts.data.filter((a) => a.status === 'active' && !a.hideBalance);
  const holdings = p.holdings.filter((h) => !h.archived);
  if (shown.length === 0 && holdings.length === 0) {
    return (
      <div>
        {header}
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
      </div>
    );
  }

  const composition = netWorthComposition(accounts.data, base, {
    stocks: p.totals.equity.currentValue,
    funds: p.totals.mf.currentValue,
  });
  const total = composition.total;
  const freshness = priceFreshness(
    holdings.map((h) => ({
      instrumentId: h.instrumentId,
      held: h.position.quantity > 0,
      priceDate: h.priceDate,
    })),
    indiaToday(new Date()),
  );

  // The current month's bridge: from last month's stored figure (only once it is locked: the
  // tally's market figure needs its Asset Value) to today's net worth.
  const last = addMonths(current, -1);
  const lastItem = items.find((i) => i.month === last);
  const opening = lastItem?.status === 'locked' ? (lastItem.headline?.cashAssetEq ?? null) : null;
  const bridge = live.data?.tally
    ? bridgeFromTally(live.data.tally, { opening, closing: total, soFar: true })
    : null;
  const closeMonth = opening === null ? (firstStoredMonth(items) !== null ? last : null) : null;
  const monthName = monthLabel(current).split(' ')[0];

  const left = (
    <div data-testid="net-worth" className="flex min-w-0 flex-col gap-4">
      <NetWorthHero
        total={total}
        base={base}
        since={latestMonthEnd(items, current)}
        asOf={asOfText(freshness.asOf, oldestRateDate(accounts.data, base))}
        unconverted={composition.unconverted.length}
        missingPrices={!p.totals.all.complete}
      />
      <Composition
        composition={composition}
        base={base}
        portfolio={{ stocks: p.totals.equity, funds: p.totals.mf }}
      />
    </div>
  );

  const from = rangeStart(range, current, firstStoredMonth(items));
  const rows = monthRows(items, { current, from, live: bridge, today: total });
  const history =
    months.isSuccess && firstStoredMonth(items) !== null ? (
      <Suspense fallback={<CardSkeleton />}>
        <HistoryChart
          points={historySeries(items, { current, today: total, from })}
          rows={rows}
          base={base}
          current={current}
          range={range}
          onRange={(r: HistoryRange) =>
            update((q) => setOrDelete(q, 'range', r === 'all' ? null : r))
          }
          onMonth={openMonth}
        />
      </Suspense>
    ) : months.isSuccess ? (
      <SectionCard id="nw-history" title="History">
        <p className="text-subhead text-muted-foreground" data-testid="nw-history-empty">
          Your history starts with your first month-end figure, when you close a month.
        </p>
      </SectionCard>
    ) : null;

  const why = (
    <SectionCard id="nw-why" title="Why it changed" subtitle={`${monthName} so far`}>
      {bridge ? (
        <NetWorthBridgeView
          bridge={bridge}
          base={base}
          openingMonth={last}
          closingLabel="Today"
          closeMonth={closeMonth}
          onPart={openPart}
        />
      ) : live.isLoadingError || months.isLoadingError ? (
        <ErrorState
          error={live.error ?? months.error}
          onRetry={() => {
            void live.refetch();
            void months.refetch();
          }}
        />
      ) : (
        <CardSkeleton className="border-0 p-0" />
      )}
    </SectionCard>
  );

  return (
    <div>
      {header}
      {layout === 'desktop' ? (
        <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start gap-6">
          {left}
          <div className="flex min-w-0 flex-col gap-4">
            {why}
            {history}
          </div>
          {months.isSuccess && rows.length > 0 ? (
            <div className="col-span-2">
              <MonthTable rows={rows} base={base} onMonth={openMonth} />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {left}
          {why}
          {history}
        </div>
      )}

      <MonthSheet
        month={month}
        part={month ? part : null}
        items={items}
        base={base}
        current={current}
        live={bridge}
        liveCloseMonth={closeMonth}
        onPart={(next) => update((q) => setOrDelete(q, 'part', next))}
        onClose={closeMonthSheet}
      />

      <ResponsivePanel
        open={part !== null && monthParam === null && bridge !== null}
        onOpenChange={(open) => !open && closePart()}
        history={false}
        desktop="side"
        detents="medium-large"
      >
        <PanelContent>
          {shownPart && bridge ? (
            <>
              <PanelHeader>
                <PanelTitle>{PART_LABEL[shownPart]}</PanelTitle>
                <PanelDescription>{monthName} so far</PanelDescription>
              </PanelHeader>
              <BridgePartDetail
                part={shownPart}
                month={current}
                bridge={bridge}
                base={base}
                items={items}
              />
            </>
          ) : null}
        </PanelContent>
      </ResponsivePanel>
    </div>
  );
}

/** A card with a title (h2) and a muted subtitle beside it. */
function SectionCard({
  id,
  title,
  subtitle,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-3 p-4 pointer-fine:p-3" aria-labelledby={id}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 id={id} className="text-headline font-semibold">
          {title}
        </h2>
        {subtitle ? <p className="text-subhead text-muted-foreground">{subtitle}</p> : null}
      </div>
      {children}
    </Card>
  );
}
