/**
 * Investments, was Portfolio (SPEC §6.6 "The page", v0.42; UX_PLAN U12): the segment's figures,
 * the prices' date and flags, the holdings (rows on the phone, a sortable table on the Mac), the
 * sold and archived ones, and the allocation. Segment and sort live in the URL
 * (`?type=equity|mf&sort=&dir=`). Figures come from the API (packages/core `buildPortfolio`);
 * this only lays them out.
 */
import { indiaToday, priceFreshness, type InstrumentType } from '@mm/core';
import { PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { Allocation } from '@/components/investments/allocation';
import { HoldingsList, type HoldingsGroup } from '@/components/investments/holdings-list';
import { HoldingsTable } from '@/components/investments/holdings-table';
import {
  InvestmentsFigures,
  NeedsAttention,
  PricesRow,
} from '@/components/investments/investments-header';
import { PnlText } from '@/components/investments/price-flag';
import { RealisedSheet } from '@/components/investments/realised-sheet';
import { LargeTitleHeader } from '@/components/page-header';
import { InstrumentDialog } from '@/components/portfolio-dialogs';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { OptionSheet } from '@/components/transactions/option-sheet';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { Badge } from '@/components/ui/misc';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { WealthSegments } from '@/components/wealth-segments';
import { usePortfolio } from '@/data';
import { useLayout } from '@/lib/layout';
import { dayMonth } from '@/lib/net-worth';
import {
  naturalDir,
  nextSort,
  parseInvestmentsParams,
  SEGMENT_OPTIONS,
  soldOut,
  SORT_KEYS,
  SORT_LABEL,
  sortHoldings,
  sortParams,
  TYPE_LABEL,
  type InvestmentsSegment,
  type SortDir,
  type SortKey,
} from '@/lib/portfolio';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';

const EMPTY_SEGMENT: Record<InstrumentType, string> = {
  equity: 'No stocks yet',
  mf: 'No mutual funds yet',
};

export function InvestmentsPage() {
  const portfolio = usePortfolio();
  const { layout } = useLayout();
  const wide = layout === 'desktop';
  const [params, setParams] = useUrlParams();
  const { type: segment, sort, dir } = parseInvestmentsParams(params);
  const [adding, setAdding] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [realised, setRealised] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const setSegment = (type: InvestmentsSegment) =>
    setParams((next) => setOrDelete(next, 'type', type === 'all' ? null : type));
  const setSort = (key: SortKey, direction: SortDir) =>
    setParams((next) => {
      const values = sortParams(key, direction);
      setOrDelete(next, 'sort', values.sort);
      setOrDelete(next, 'dir', values.dir);
    });

  const header = (
    <>
      <LargeTitleHeader
        title="Investments"
        actions={
          wide ? (
            <Button onClick={() => setAdding(true)}>
              <PlusIcon /> Add instrument
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Add instrument"
              onClick={() => setAdding(true)}
            >
              <PlusIcon className="size-6" />
            </Button>
          )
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

  const inSegment = p.holdings.filter((h) => segment === 'all' || h.type === segment);
  const archivedCount = inSegment.filter((h) => h.archived).length;
  const listed = inSegment.filter((h) => showArchived || !h.archived);
  const held = listed.filter((h) => !soldOut(h));
  const sold = sortHoldings(listed.filter(soldOut), 'name', 'asc');
  const totals = p.totals[segment];

  // PLAN 8.5: how current the held instruments' prices are (India date, Mon–Fri).
  const freshness = priceFreshness(
    inSegment
      .filter((h) => !h.archived)
      .map((h) => ({
        instrumentId: h.instrumentId,
        held: h.position.quantity > 0,
        priceDate: h.priceDate,
      })),
    indiaToday(new Date()),
  );
  const stale = new Map(freshness.stale.map((s) => [s.instrumentId, s.date]));

  const types: InstrumentType[] = segment === 'all' ? ['equity', 'mf'] : [segment];
  const groups: HoldingsGroup[] = types
    .map((type) => ({
      key: type,
      title: segment === 'all' ? TYPE_LABEL[type] : null,
      holdings: sortHoldings(
        held.filter((h) => h.type === type),
        sort,
        dir,
      ),
    }))
    .filter((g) => g.holdings.length > 0);
  const since = p.monthEnd ? dayMonth(p.monthEnd.date) : null;
  const dividends = inSegment.reduce((s, h) => s + h.dividends, 0);

  const segments = (
    <SegmentedControl<InvestmentsSegment>
      aria-label="Show"
      value={segment}
      onChange={setSegment}
      options={SEGMENT_OPTIONS}
      className={wide ? 'mb-4' : 'mb-4 w-full'}
    />
  );

  if (inSegment.length === 0)
    return (
      <div>
        {header}
        {segments}
        <EmptyState
          title={EMPTY_SEGMENT[segment as InstrumentType]}
          action={<Button onClick={() => setAdding(true)}>Add instrument</Button>}
        />
        {dialog}
      </div>
    );

  return (
    <div>
      {header}
      {segments}
      <InvestmentsFigures
        figures={{ totals, currency: p.currency, since, periods: p.periods }}
        wide={wide}
        onRealised={() => setRealised(true)}
      />
      <PricesRow
        asOf={freshness.asOf}
        stale={freshness.stale.length}
        estimated={totals.estimated}
        onShowStale={() => setSort('price_date', 'asc')}
      />
      <NeedsAttention holdings={held} />

      {groups.length > 0 ? (
        wide ? (
          <HoldingsTable
            groups={groups}
            totals={totals}
            segment={segment}
            currency={p.currency}
            sinceLabel={since ? `Since ${since}` : 'Since month-end'}
            sort={sort}
            dir={dir}
            onSort={(key) => {
              const next = nextSort({ sort, dir }, key);
              setSort(next.sort, next.dir);
            }}
            stale={stale}
          />
        ) : (
          <HoldingsList groups={groups} stale={stale} sort={sort} onSort={() => setSorting(true)} />
        )
      ) : null}

      {sold.length > 0 ? (
        <Disclosure
          className="mt-4"
          title={`Sold (${sold.length})`}
          summary="Nothing held any more; realised P&L all time"
          data-testid="sold-holdings"
        >
          <GroupedList className="-mx-4">
            {sold.map((h) => (
              <Row
                key={h.instrumentId}
                to={`/investments/${h.instrumentId}`}
                title={
                  <span className="flex items-center gap-1.5">
                    <span className="truncate">{h.name}</span>
                    {h.archived ? <Badge>Archived</Badge> : null}
                  </span>
                }
                value={<PnlText minor={h.position.realizedPnl} currency={h.currency} whole />}
              />
            ))}
          </GroupedList>
        </Disclosure>
      ) : null}
      {archivedCount > 0 ? (
        <label className="mt-4 flex min-h-11 items-center gap-3 px-1 text-subhead text-muted-foreground">
          <input
            type="checkbox"
            className="size-5"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          Show archived ({archivedCount})
        </label>
      ) : null}

      <Allocation p={p} segment={segment} wide={wide} />

      <OptionSheet
        open={sorting}
        onOpenChange={setSorting}
        title="Sort holdings"
        description="Choose what the holdings are sorted by."
        options={SORT_KEYS.map((key) => ({ value: key, label: SORT_LABEL[key] }))}
        value={sort}
        onSelect={(key) => setSort(key as SortKey, naturalDir(key as SortKey))}
      />
      <RealisedSheet
        open={realised}
        onOpenChange={setRealised}
        totals={totals}
        periods={p.periods}
        dividends={dividends}
        currency={p.currency}
        scope={segment === 'all' ? 'All investments' : TYPE_LABEL[segment]}
      />
      {dialog}
    </div>
  );
}
