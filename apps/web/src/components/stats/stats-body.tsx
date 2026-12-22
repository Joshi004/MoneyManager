import {
  previousLabel,
  spanLabel,
  statsPeriodTitle,
  statsSummary,
  topDrivers,
  type Category,
  type ReportMonth,
  type ReportResponse,
} from '@mm/core';
import { LineChartIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EmptyState } from '@/components/states';
import {
  QUARTERLY_AFTER,
  bucketMonths,
  quarterOf,
  reportRange,
  shortMonth,
  type ReportFilters,
} from '@/lib/report-view';
import { crumbs as crumbsOf, type StatsParams, type StatsTrend } from '@/lib/stats-url';
import { bucketSpan, isQuarterKey, selectedBucket } from '@/lib/stats-view';
import { useStatsSelection } from '@/lib/use-stats-selection';
import { cn } from '@/lib/utils';
import { BalanceCard } from './balance-card';
import { IncomeSpendingCard } from './income-spending-card';
import { KeyFigures } from './key-figures';
import { CategoryBreakdown, CategoryTrendChart, TotalCashChart } from './legacy-cards';
import { LabelsCard, MerchantsCard } from './list-cards';
import { MonthDetail } from './month-detail';
import { SelectionFrame } from './selection-frame';
import { TrackingCard } from './tracking-card';

const NOTICE = 'rounded-lg bg-secondary px-3 py-2 text-sm text-muted-foreground';

/** "December", for "includes December so far". */
function monthName(month: string): string {
  return new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(
    'en-GB',
    { month: 'long' },
  );
}

/**
 * Stats' figures for one report (UX_PLAN U13): the period line and notices, the key figures with
 * their comparisons, the cards (two columns on the Mac), and the selected month in a sheet, a
 * dialog or, on the Mac, a pane beside the cards.
 */
export function StatsBody({
  report,
  compareMonths,
  stale,
  params,
  filters,
  categories,
  current,
  today,
  inline,
  onTrend,
  onClearSelection,
}: {
  report: ReportResponse;
  /** The comparison report's months; null for All or while it loads. */
  compareMonths: readonly ReportMonth[] | null;
  /** The report is the previous query's, shown while the new one loads. */
  stale: boolean;
  params: StatsParams;
  filters: ReportFilters;
  categories: readonly Category[];
  current: string;
  today: string;
  /** The Mac: the selection is a pane beside the cards. */
  inline: boolean;
  onTrend: (trend: StatsTrend) => void;
  /** Drop a selection that isn't in the period (a deep link, a period switch). */
  onClearSelection: () => void;
}) {
  const c = report.currency;
  const filtered = Boolean(filters.accountId || filters.categoryId || filters.labelId);
  const quarterly = report.months.length > QUARTERLY_AFTER;
  const buckets = useMemo(() => bucketMonths(report.months, quarterly), [report.months, quarterly]);
  const range = reportRange(report);
  const span = { from: report.from, to: report.to };
  const allMonths = useMemo(
    () => [...(compareMonths ?? []).filter((m) => m.month < report.from), ...report.months],
    [compareMonths, report.from, report.months],
  );
  const summary = statsSummary({
    months: report.months,
    compare: compareMonths,
    period: params.period,
    range: span,
    current,
    today,
    firstMonth: report.firstMonth,
    filtered,
  });
  const title = statsPeriodTitle(params.period, { from: report.from, to: report.to });
  const months = spanLabel(span);

  // The selection: the month shown stays while the sheet slides away.
  const selection = useStatsSelection();
  const sel = params.selection;
  const bucket = selectedBucket(buckets, report.months, sel.month);
  const [shownKey, setShownKey] = useState(sel.month);
  if (sel.month && bucket && sel.month !== shownKey) setShownKey(sel.month);
  const shown = selectedBucket(buckets, report.months, shownKey);
  const missing = Boolean(sel.month) && !bucket && !stale;
  useEffect(() => {
    if (missing) onClearSelection();
  }, [missing, onClearSelection]);

  const names = useMemo(() => {
    const byId = new Map(categories.map((x) => [x.id, x.name]));
    for (const x of report.categories) if (x.categoryId) byId.set(x.categoryId, x.name);
    return (id: string | null) => (id === null ? 'Uncategorized' : (byId.get(id) ?? 'Category'));
  }, [categories, report.categories]);
  const path = crumbsOf(sel.month ? { month: sel.month, explain: false } : { explain: false }, {
    month: shortMonth,
    category: (id) => names(id),
    part: (part) => part,
  });
  const close = () => selection.stepTo(path[0]!.selection, path.length - 1);
  const select = (key: string) => selection.select('month', key);

  const hasData =
    report.months.some(
      (m) => (m.spending ?? 0) !== 0 || (m.income ?? 0) !== 0 || m.totalCash !== null,
    ) || report.categories.length > 0;
  if (!hasData) {
    return (
      <div className="mt-4">
        <EmptyState icon={<LineChartIcon className="size-6" />} title="Nothing in this period">
          Pick a longer period, or clear the filters.
        </EmptyState>
      </div>
    );
  }

  const open = Boolean(sel.month && bucket);
  const combined = report.months.filter((m) => m.combinedInto);
  const n = report.unconvertedCount;

  const frame = shown ? (
    <SelectionFrame
      inline={inline}
      open={open}
      title={isQuarterKey(shown.key) ? shown.label : shortMonth(shown.key)}
      crumbs={path}
      onStep={(crumb) => selection.stepTo(crumb.selection, path.length - 1 - crumb.depth)}
      onClose={close}
    >
      <SelectedMonth
        bucketKey={shown.key}
        buckets={buckets}
        report={report}
        allMonths={allMonths}
        filters={filters}
        filtered={filtered}
        names={names}
        current={current}
        today={today}
        onSelectMonth={select}
      />
    </SelectionFrame>
  ) : null;

  return (
    <div
      className={cn(
        'mt-4',
        inline && open && 'grid grid-cols-[minmax(0,1fr)_400px] items-start gap-4',
      )}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <p className="text-sm text-muted-foreground" data-testid="report-period">
          {params.period === 'custom' ? months : `${title} · ${months}`}
          {quarterly ? ' · bars by quarter' : ''}
          {c !== report.baseCurrency ? ` · in ${c}, each month at its month-end rate` : ''}
        </p>
        {filtered ? (
          <p className={NOTICE}>
            The month figures (income, savings, Total Cash, Unaccounted) are for the whole
            household, so they're hidden while a filter is set.
          </p>
        ) : null}
        {n > 0 ? (
          <p className={NOTICE}>
            {n === 1 ? '1 transaction' : `${n} transactions`} in another currency{' '}
            {n === 1 ? 'has' : 'have'} no exchange rate and {n === 1 ? "isn't" : "aren't"} counted.
            Open and save {n === 1 ? 'it' : 'each one'} to value it.
          </p>
        ) : null}
        {report.missingRates.length > 0 ? (
          <p className={NOTICE}>
            No {c} rate for {report.missingRates.map(shortMonth).join(', ')}: those months are left
            out. Try again later.
          </p>
        ) : null}

        <KeyFigures
          title={title}
          partialNote={summary.partial ? `includes ${monthName(current)} so far` : undefined}
          summary={summary}
          against={summary.previous ? previousLabel(params.period, summary.previous) : null}
          currency={c}
          filtered={filtered}
        />

        <div className={cn('grid items-start gap-4', !(inline && open) && 'lg:grid-cols-2')}>
          {!filtered ? (
            <IncomeSpendingCard
              buckets={buckets}
              quarterly={quarterly}
              months={report.months}
              compareMonths={compareMonths ?? []}
              firstMonth={report.firstMonth}
              currency={c}
              trend={params.trend}
              onTrend={onTrend}
              selected={sel.month}
              onSelect={select}
            />
          ) : null}
          <CategoryTrendChart
            report={report}
            buckets={buckets}
            filters={filters}
            categories={categories}
          />
          <CategoryBreakdown report={report} range={range} filters={filters} />
          {report.balance ? (
            <BalanceCard
              balance={report.balance}
              from={report.from}
              to={report.to}
              current={current}
            />
          ) : null}
          {!filtered ? (
            <>
              <TotalCashChart months={report.months} currency={c} />
              <TrackingCard buckets={buckets} currency={c} selected={sel.month} onSelect={select} />
            </>
          ) : null}
          <MerchantsCard report={report} range={range} filters={filters} />
          <LabelsCard report={report} range={range} filters={filters} />
        </div>

        {combined.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            {combined
              .map((m) => `${shortMonth(m.month)} is combined with ${shortMonth(m.combinedInto!)}`)
              .join('; ')}
            : the sheet skipped it, so its spending counts in the next month.
          </p>
        ) : null}
      </div>
      {frame}
    </div>
  );
}

/** The selected bar's figures, compared with the bar before and the 12-month average. */
function SelectedMonth({
  bucketKey,
  buckets,
  report,
  allMonths,
  filters,
  filtered,
  names,
  current,
  today,
  onSelectMonth,
}: {
  bucketKey: string;
  buckets: ReturnType<typeof bucketMonths>;
  report: ReportResponse;
  allMonths: readonly ReportMonth[];
  filters: ReportFilters;
  filtered: boolean;
  names: (id: string | null) => string;
  current: string;
  today: string;
  onSelectMonth: (month: string) => void;
}) {
  const bucket = selectedBucket(buckets, report.months, bucketKey)!;
  const s = bucketSpan(bucket, report.months);
  const inSpan = (m: ReportMonth, from: string, to: string) => m.month >= from && m.month <= to;
  const summary = statsSummary({
    months: report.months.filter((m) => inSpan(m, s.from, s.to)),
    compare: allMonths,
    period: 'custom',
    range: s,
    current,
    today,
    firstMonth: report.firstMonth,
    filtered,
  });
  const prev = summary.previous;
  const byCategory = (list: readonly ReportMonth[]) =>
    list.flatMap((m) => m.spendingByCategory.map((x) => ({ key: x.categoryId, amount: x.amount })));
  const drivers = prev
    ? topDrivers(
        byCategory(bucket.months),
        byCategory(allMonths.filter((m) => inSpan(m, prev.from, prev.to))),
      )
    : [];
  return (
    <MonthDetail
      bucket={bucket}
      summary={summary}
      against={prev ? previousLabel('custom', prev) : null}
      monthEnd={bucket.months.at(-1)?.cashAssetEq ?? null}
      drivers={drivers}
      categoryName={names}
      currency={report.currency}
      filters={filters}
      filtered={filtered}
      quarterMonths={
        isQuarterKey(bucket.key)
          ? report.months.filter((m) => !m.combinedInto && quarterOf(m.month) === bucket.key)
          : []
      }
      onSelectMonth={onSelectMonth}
    />
  );
}
