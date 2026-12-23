import { clsx } from 'clsx';
import type { PortfolioTotals } from '@mm/core';
import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react';
import type * as React from 'react';
import { Link } from 'react-router';
import { InstitutionLogo } from '@/components/institution-logo';
import { Badge } from '@/components/ui/misc';
import { useMoney, useUnits } from '@/lib/format';
import { dayMonth } from '@/lib/net-worth';
import {
  holdingDetail,
  priceFlag,
  signedPercent,
  weightOf,
  type HoldingView,
  type InvestmentsSegment,
  type SortDir,
  type SortKey,
} from '@/lib/portfolio';
import { percent } from '@/lib/report-view';
import type { HoldingsGroup } from './holdings-list';
import { PnlText, PriceFlagText } from './price-flag';

const COLUMNS = 10;

// Sticky cells need an opaque background (the rows scroll under them) and their own layer.
const HEAD = 'sticky top-0 z-20 border-b bg-card px-3 py-2 font-medium whitespace-nowrap';
const FIRST = 'sticky left-0 z-10 bg-card';
const FOOT = 'sticky bottom-0 z-20 border-t bg-card px-3 py-2 font-semibold whitespace-nowrap';
const CELL = 'px-3 py-1.5 text-right whitespace-nowrap group-hover:bg-muted';

/**
 * The Mac's holdings table (UX_PLAN U12.3, decision 12): Instrument · Qty · Avg cost · Price ·
 * Invested · Value · P&L · P&L % · Since month-end · Weight, in its own scroller so the header,
 * the first column and the totals row stay put. The sortable headers are buttons inside
 * `<th aria-sort>`; the current column flips its direction. On All, stocks and funds are two
 * groups, each sorted; one totals row for the segment.
 */
export function HoldingsTable({
  groups,
  totals,
  segment,
  currency,
  sinceLabel,
  sort,
  dir,
  onSort,
  stale,
}: {
  groups: HoldingsGroup[];
  totals: PortfolioTotals;
  segment: InvestmentsSegment;
  currency: string;
  /** "Since 30 Nov", or "Since month-end" without a reference month-end. */
  sinceLabel: string;
  sort: SortKey;
  dir: SortDir;
  onSort: (key: SortKey) => void;
  stale: ReadonlyMap<string, string>;
}) {
  const money = useMoney();
  const head = (key: SortKey | null, label: string, first = false) => (
    <SortHeader
      sortKey={key}
      label={label}
      active={key !== null && key === sort}
      dir={dir}
      onSort={onSort}
      first={first}
    />
  );
  return (
    <div
      className="mt-4 max-h-[calc(100dvh-7rem)] overflow-auto rounded-xl border bg-card"
      data-testid="holdings-scroller"
    >
      <table
        className="w-full border-separate border-spacing-0 text-sm tabular-nums"
        data-testid="holdings-table"
      >
        <thead className="text-xs text-muted-foreground">
          <tr>
            {head('name', 'Instrument', true)}
            {head(null, 'Qty')}
            {head(null, 'Avg cost')}
            {head('price_date', 'Price')}
            {head('invested', 'Invested')}
            {head('value', 'Value')}
            {head('pnl', 'P&L')}
            {head('pnl_pct', 'P&L %')}
            {head('since', sinceLabel)}
            {head(null, 'Weight')}
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.key}>
            {g.title ? (
              <tr>
                <th
                  colSpan={COLUMNS}
                  scope="colgroup"
                  className="border-b bg-muted px-0 py-1 text-left text-footnote font-semibold text-muted-foreground uppercase dark:bg-secondary"
                >
                  <span className="sticky left-0 px-3">{g.title}</span>
                </th>
              </tr>
            ) : null}
            {g.holdings.map((h) => (
              <HoldingTableRow key={h.instrumentId} h={h} segment={segment} stale={stale} />
            ))}
          </tbody>
        ))}
        <tfoot>
          <tr data-testid="holdings-total">
            <th scope="row" className={clsx(FOOT, 'left-0 z-30 text-left')}>
              Total
            </th>
            <td className={FOOT} />
            <td className={FOOT} />
            <td className={FOOT} />
            <td className={clsx(FOOT, 'text-right')}>
              {money(totals.invested, currency, { whole: true })}
            </td>
            <td className={clsx(FOOT, 'text-right')} data-testid="holdings-total-value">
              {totals.complete ? null : <span className="text-muted-foreground">≈ </span>}
              {money(totals.currentValue, currency, { whole: true })}
            </td>
            <td className={clsx(FOOT, 'text-right')}>
              <PnlText minor={totals.unrealizedPnl} currency={currency} whole />
            </td>
            <td className={clsx(FOOT, 'text-right')}>
              <PnlPercent bp={totals.growthBp} />
            </td>
            <td className={clsx(FOOT, 'text-right')}>
              {totals.sinceMonthEnd !== null && !totals.sinceMonthEndComplete ? (
                <span className="text-muted-foreground">≈ </span>
              ) : null}
              <PnlText minor={totals.sinceMonthEnd} currency={currency} whole />
            </td>
            <td className={clsx(FOOT, 'text-right')}>
              {percent(totals.currentValue > 0 ? 10_000 : null)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function SortHeader({
  sortKey,
  label,
  active,
  dir,
  onSort,
  first,
}: {
  sortKey: SortKey | null;
  label: string;
  active: boolean;
  dir: SortDir;
  onSort: (key: SortKey) => void;
  first: boolean;
}) {
  const Arrow = dir === 'asc' ? ArrowUpIcon : ArrowDownIcon;
  return (
    <th
      scope="col"
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}
      className={clsx(HEAD, first ? 'left-0 z-30 text-left' : 'text-right')}
    >
      {sortKey ? (
        <button
          type="button"
          onClick={() => onSort(sortKey)}
          className={clsx(
            '-mx-1.5 inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
            active && 'text-foreground',
            !first && 'flex-row-reverse',
          )}
        >
          {label}
          <Arrow aria-hidden className={clsx('size-3.5', !active && 'invisible')} />
        </button>
      ) : (
        label
      )}
    </th>
  );
}

function PnlPercent({ bp }: { bp: number | null }) {
  const tone = bp === null || bp === 0 ? '' : bp > 0 ? 'text-income-strong' : 'text-destructive';
  return <span className={tone}>{signedPercent(bp)}</span>;
}

function Muted({ children }: { children: React.ReactNode }) {
  return <span className="block text-xs text-muted-foreground">{children}</span>;
}

function HoldingTableRow({
  h,
  segment,
  stale,
}: {
  h: HoldingView;
  segment: InvestmentsSegment;
  stale: ReadonlyMap<string, string>;
}) {
  const money = useMoney();
  const units = useUnits();
  const flag = priceFlag(h, stale);
  const weight = weightOf(h, segment);
  return (
    <tr className="group" data-testid="holding-table-row">
      <td
        className={clsx(
          FIRST,
          'min-w-48 border-b border-border/60 px-3 py-1.5 group-hover:bg-muted',
        )}
      >
        <span className="flex items-center gap-2.5">
          {h.type === 'mf' ? <InstitutionLogo institution={h.name} size={32} /> : null}
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <Link
                to={`/investments/${h.instrumentId}`}
                className="truncate font-medium outline-none hover:underline focus-visible:underline"
              >
                {h.name}
              </Link>
              {h.active ? null : <Badge>Inactive</Badge>}
              {h.archived ? <Badge>Archived</Badge> : null}
            </span>
            <Muted>{holdingDetail(h)}</Muted>
          </span>
        </span>
      </td>
      <td className={clsx(CELL, 'border-b border-border/60')}>
        {units.quantity(h.position.quantity)}
        {h.position.pendingBuys > 0 ? <Muted>+ pending</Muted> : null}
      </td>
      <td className={clsx(CELL, 'border-b border-border/60')}>
        {h.valuation.averagePrice === null
          ? '–'
          : units.price(h.valuation.averagePrice, h.currency)}
      </td>
      <td className={clsx(CELL, 'border-b border-border/60')}>
        {h.price === null ? '–' : units.price(h.price, h.currency)}
        {flag ? (
          <span className="block text-xs">
            <PriceFlagText flag={flag} short />
          </span>
        ) : h.priceDate ? (
          <Muted>{dayMonth(h.priceDate)}</Muted>
        ) : null}
      </td>
      <td className={clsx(CELL, 'border-b border-border/60')}>
        {money(h.valuation.invested, h.currency)}
      </td>
      <td className={clsx(CELL, 'border-b border-border/60 font-medium')}>
        {money(h.valuation.currentValue ?? 0, h.currency)}
      </td>
      <td className={clsx(CELL, 'border-b border-border/60')}>
        <PnlText minor={h.valuation.unrealizedPnl} currency={h.currency} />
      </td>
      <td className={clsx(CELL, 'border-b border-border/60')}>
        <PnlPercent bp={h.valuation.growthBp} />
      </td>
      <td className={clsx(CELL, 'border-b border-border/60')} data-testid="holding-since">
        <PnlText minor={h.sinceMonthEnd} currency={h.currency} />
      </td>
      <td className={clsx(CELL, 'border-b border-border/60')}>
        {percent(weight.current)}
        <Muted>{percent(weight.invested)}</Muted>
      </td>
    </tr>
  );
}
