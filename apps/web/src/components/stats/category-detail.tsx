import {
  comparisonSpan,
  previousLabel,
  statsSummary,
  type Category,
  type MonthSpan,
  type ReportQuery,
  type StatsPeriod,
} from '@mm/core';
import { Money } from '@/components/money';
import { wholeIsZero } from '@/lib/money-display';
import { ErrorState, LoadingList } from '@/components/states';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { useStatsReports } from '@/data';
import { transactionsLink, type ReportFilters } from '@/lib/report-view';
import { categoryTotals, changeView, rankedRows, type RankedRow } from '@/lib/stats-view';
import { ChangeLine } from './change-line';
import { Figure, Hint } from './month-detail';
import { RankedList } from './ranked-list';

/** What a category or merchant sheet covers: the selected month, or else the period. */
export interface StatsScope {
  period: StatsPeriod;
  /** Its months, as the report asks for them. */
  range: MonthSpan;
  /** Its dates, for links into the transactions (combined months included). */
  dates: { from: string; to: string };
}

/**
 * A category's sheet or pane (UX_PLAN U13.5): its spending in the month or the period, against the
 * previous span and the 12-month average; its sub-categories (each a step deeper; the parent's own
 * spending reads "Food › Other", D4); its top merchants (each a step deeper); and **View
 * transactions**. Its figures are a report of their own with the category as the filter, asked
 * for only while the sheet is open. Spending without a category can't be filtered on: it shows
 * its amount only.
 */
export function CategoryDetail({
  cat,
  scope,
  pageQuery,
  filters,
  categories,
  uncategorized,
  current,
  today,
  onSelectCategory,
  onSelectMerchant,
}: {
  /** A category id, or `none`. */
  cat: string;
  scope: StatsScope;
  /** The page's report query: its filters and currency carry over. */
  pageQuery: ReportQuery;
  filters: ReportFilters;
  categories: readonly Category[];
  /** Spending without a category in the scope (for `cat=none`). */
  uncategorized: number;
  current: string;
  today: string;
  onSelectCategory: (id: string) => void;
  onSelectMerchant: (name: string) => void;
}) {
  const none = cat === 'none';
  const query: ReportQuery = {
    ...pageQuery,
    from: scope.range.from,
    to: scope.range.to,
    ...(none ? {} : { categoryId: cat }),
    withBalance: 'false',
  };
  const { report, compare } = useStatsReports(query, comparisonSpan(scope.period, scope.range), {
    enabled: !none,
  });
  const currency = report.data?.currency ?? pageQuery.currency ?? 'INR';

  if (none) {
    return (
      <>
        <ul className="flex flex-col divide-y rounded-xl border" data-testid="category-figures">
          <Figure
            label="Spending"
            value={<Money minor={uncategorized} currency={currency} format="whole" />}
          />
        </ul>
        <p className="px-1 text-subhead text-muted-foreground">
          Spending without a category. Give these transactions one in Transactions to see them here.
        </p>
      </>
    );
  }
  if (report.isPending) return <LoadingList rows={3} />;
  if (report.isLoadingError)
    return <ErrorState error={report.error} onRetry={() => report.refetch()} />;

  const r = report.data;
  const summary = statsSummary({
    months: r.months,
    compare: compare?.data?.months ?? null,
    period: scope.period,
    range: { from: r.from, to: r.to },
    current,
    today,
    firstMonth: r.firstMonth,
    filtered: true,
  });
  const s = summary.spending;
  const against = summary.previous ? previousLabel(scope.period, summary.previous) : null;
  const v = against ? changeView(s.changeBp, 'down') : null;
  const prev = summary.previous;
  const previousBy = new Map(
    prev
      ? categoryTotals(
          (compare?.data?.months ?? []).filter((m) => m.month >= prev.from && m.month <= prev.to),
        ).map((c) => [c.categoryId, c.amount])
      : [],
  );
  const subs = r.categories.some((c) => c.categoryId !== cat) ? rankedRows(r.categories) : [];
  const delta = (row: RankedRow) => {
    if (!prev) return null;
    const d = row.amount - (previousBy.get(row.categoryId) ?? 0);
    if (wholeIsZero(d, currency)) return null;
    return (
      <span className="text-footnote text-muted-foreground tabular-nums">
        {d > 0 ? '+' : '−'}
        <Money minor={Math.abs(d)} currency={currency} format="whole" /> {against}
      </span>
    );
  };
  const amount = s.value ?? 0;

  return (
    <>
      <ul className="flex flex-col divide-y rounded-xl border" data-testid="category-figures">
        <Figure
          label="Spending"
          value={<Money minor={amount} currency={currency} format="whole" />}
        >
          {v ? <ChangeLine change={v} against={against} /> : null}
          {summary.averageShown && s.average !== null ? (
            <Hint>
              12-month avg <Money minor={s.average} currency={currency} format="whole" />
            </Hint>
          ) : null}
        </Figure>
      </ul>

      {amount !== 0 ? (
        <GroupedList data-testid="category-links">
          <Row
            title="View transactions"
            to={transactionsLink(scope.dates, filters, { categoryId: cat })}
          />
        </GroupedList>
      ) : null}

      {subs.length > 0 ? (
        <section className="flex flex-col gap-1.5" aria-label="Sub-categories">
          <h3 className="px-1 text-subhead font-semibold text-muted-foreground">Sub-categories</h3>
          <RankedList
            rows={subs}
            categories={categories}
            currency={currency}
            name={(row) => (row.categoryId === cat ? `${row.name} › Other` : row.name)}
            selectable={(row) => row.categoryId !== null && row.categoryId !== cat}
            onSelect={(row) => onSelectCategory(row.categoryId!)}
            detail={delta}
            testId="category-subs"
          />
        </section>
      ) : null}

      {r.merchants.length > 0 ? (
        <GroupedList title="Top merchants" data-testid="category-merchants">
          {r.merchants.slice(0, 5).map((m) => (
            <Row
              key={m.key}
              title={m.name}
              detail={`${m.count} transaction${m.count === 1 ? '' : 's'}`}
              value={<Money minor={m.amount} currency={currency} format="whole" />}
              onClick={() => onSelectMerchant(m.name)}
            />
          ))}
        </GroupedList>
      ) : null}
    </>
  );
}
