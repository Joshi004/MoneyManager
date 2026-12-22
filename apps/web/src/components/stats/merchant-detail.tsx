import type { ReportQuery, ReportResponse } from '@mm/core';
import { Money } from '@/components/money';
import { ErrorState, LoadingList } from '@/components/states';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { useReport } from '@/data';
import { transactionsLink, type ReportFilters } from '@/lib/report-view';
import { shareText } from '@/lib/stats-view';
import type { StatsScope } from './category-detail';
import { Figure } from './month-detail';

/**
 * A merchant's sheet or pane (UX_PLAN U13.5, decision 13): its spending and count in the month or
 * the period (within the category when one was picked first), its share of that spending, and
 * **View transactions**. No comparison: merchants are listed per report, not per month. The
 * figures come from the category's report (already loaded by its sheet), a month's own report, or
 * the page's.
 */
export function MerchantDetail({
  name,
  cat,
  scope,
  pageReport,
  pageQuery,
  filters,
  ownReport,
}: {
  name: string;
  /** The category picked before it (`none` is not a filter). */
  cat: string | undefined;
  scope: StatsScope;
  pageReport: ReportResponse;
  pageQuery: ReportQuery;
  filters: ReportFilters;
  /** The page's report covers the scope (no month, no category): no request of its own. */
  ownReport: boolean;
}) {
  const categoryId = cat && cat !== 'none' ? cat : undefined;
  const query: ReportQuery = {
    ...pageQuery,
    from: scope.range.from,
    to: scope.range.to,
    ...(categoryId ? { categoryId } : {}),
    withBalance: 'false',
  };
  const scoped = useReport(query, { enabled: !ownReport });
  if (!ownReport && scoped.isPending) return <LoadingList rows={2} />;
  if (!ownReport && scoped.isLoadingError)
    return <ErrorState error={scoped.error} onRetry={() => scoped.refetch()} />;
  const r = ownReport ? pageReport : scoped.data!;
  const key = name.trim().toLowerCase();
  const row = r.merchants.find((m) => m.key === key);
  const total = r.categories.reduce((sum, c) => sum + c.amount, 0);
  const c = r.currency;

  if (!row) {
    return (
      <p className="px-1 text-subhead text-muted-foreground" data-testid="merchant-figures">
        No spending at {name} here among the merchants listed.
      </p>
    );
  }
  return (
    <>
      <ul className="flex flex-col divide-y rounded-xl border" data-testid="merchant-figures">
        <Figure label="Spending" value={<Money minor={row.amount} currency={c} format="whole" />}>
          <p className="text-footnote text-muted-foreground tabular-nums">
            {row.count} transaction{row.count === 1 ? '' : 's'}
            {total > 0
              ? ` · ${shareText(Math.round((row.amount * 10_000) / total))} of the spending`
              : ''}
          </p>
        </Figure>
      </ul>
      <GroupedList data-testid="merchant-links">
        <Row
          title="View transactions"
          to={transactionsLink(scope.dates, filters, {
            ...(categoryId ? { categoryId } : {}),
            merchant: row.name,
          })}
        />
      </GroupedList>
    </>
  );
}
