import { addMonths, currentMonth, todayLocal, type MonthDetail } from '@mm/core';
import { CalendarCheckIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { Money } from '@/components/money';
import { ImportedMonth } from '@/components/month-review/imported-month';
import { MonthMenu } from '@/components/month-review/month-menu';
import { MonthReviewView } from '@/components/month-review/month-review';
import { OpenMonthView } from '@/components/month-review/open-month';
import { LargeTitleHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { Badge } from '@/components/ui/misc';
import { useMonth, useMonths, useSettings } from '@/data';
import { monthLabel } from '@/lib/dates';
import { closeHref } from '@/lib/month-close';
import { changeArrow } from '@/lib/month-review';
import { groupMonths, groupSummary, type MonthRow } from '@/lib/months';
import { cn } from '@/lib/utils';

/**
 * More → Month close (UX_PLAN U14.4): one calm row per month with its month-end net worth and
 * its change, a status only when it needs attention (Ready to close, Open); older years and every
 * imported month folded into groups.
 */
export function MonthsPage() {
  const months = useMonths();
  const last = addMonths(currentMonth(), -1);
  const lastItem = months.data?.find((m) => m.month === last);
  const groups = useMemo(
    () => (months.data ? groupMonths(months.data, todayLocal()) : null),
    [months.data],
  );

  return (
    <div>
      <LargeTitleHeader title="Month close" back="/more" />
      {months.isPending ? (
        <LoadingList />
      ) : months.isLoadingError ? (
        <ErrorState error={months.error} onRetry={() => months.refetch()} />
      ) : months.data.length === 0 || !groups ? (
        <EmptyState icon={<CalendarCheckIcon className="size-6" />} title="No months to close yet">
          A month can be closed once it has ended.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {lastItem?.status === 'open' && lastItem.kind === 'full' ? (
            <Button asChild size="lg" className="w-full">
              <Link to={closeHref(last)}>Close {monthLabel(last)}</Link>
            </Button>
          ) : null}
          {groups.recent.length > 0 ? (
            <GroupedList aria-label="Recent months">
              {groups.recent.map((row) => (
                <MonthListRow key={row.item.month} row={row} />
              ))}
            </GroupedList>
          ) : null}
          {groups.years.map((y) => (
            <Disclosure
              key={y.year}
              title={y.year}
              summary={groupSummary(y.months)}
              data-testid="month-year"
            >
              <GroupedList className="-mx-4">
                {y.months.map((row) => (
                  <MonthListRow key={row.item.month} row={row} />
                ))}
              </GroupedList>
            </Disclosure>
          ))}
          {groups.imported ? (
            <Disclosure
              title={groups.imported.label}
              summary={groupSummary(groups.imported.months)}
              data-testid="months-imported"
            >
              <GroupedList className="-mx-4">
                {groups.imported.months.map((row) => (
                  <MonthListRow key={row.item.month} row={row} />
                ))}
              </GroupedList>
            </Disclosure>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** A month in the list: its name, a status when it needs one, its net worth and the change. */
function MonthListRow({ row }: { row: MonthRow }) {
  const base = useSettings().data?.baseCurrency ?? 'INR';
  const { item, netWorth, change, status } = row;
  const arrow = change === null ? null : changeArrow(change);
  return (
    <Row
      to={status === 'ready' ? closeHref(item.month) : `/months/${item.month}`}
      title={monthLabel(item.month)}
      detail={item.combinedInto ? `Combined with ${monthLabel(item.combinedInto)}` : undefined}
      value={
        <span className="flex items-center gap-2">
          {status ? (
            <Badge
              data-testid="month-status"
              className={cn(status === 'ready' && 'bg-primary text-primary-foreground')}
            >
              {status === 'ready' ? 'Ready to close' : 'Open'}
            </Badge>
          ) : null}
          {netWorth !== null ? (
            <span className="flex flex-col items-end">
              <Money minor={netWorth} currency={base} format="whole" />
              {change !== null ? (
                <span className="text-footnote whitespace-nowrap text-muted-foreground">
                  {arrow ? (
                    <>
                      <span aria-hidden>{arrow.arrow} </span>
                      <span className="sr-only">{arrow.word} </span>
                    </>
                  ) : null}
                  <Money minor={Math.abs(change)} currency={base} format="whole" />
                </span>
              ) : null}
            </span>
          ) : null}
        </span>
      }
    />
  );
}

/**
 * One month (UX_PLAN U14.3): a locked live month reads as its review; an open one shows where its
 * close stands (or that it hasn't ended) and its tables; an imported month keeps the sheet's
 * figures. A locked month unlocks from the header's ⋯.
 */
export function MonthPage() {
  const { month = '' } = useParams();
  const detail = useMonth(month);
  const d = detail.data;
  // The review's cards take two columns on the Mac; an open or imported month is one column of
  // tables, kept to the usual page width.
  const narrow = d !== undefined && (d.imported !== null || d.status !== 'locked');
  return (
    <div className={cn(narrow && 'mx-auto w-full max-w-3xl')}>
      <LargeTitleHeader
        title={monthLabel(month)}
        back="/months"
        actions={d?.status === 'locked' ? <MonthMenu month={month} /> : undefined}
      />
      {detail.isPending ? (
        <LoadingList rows={6} />
      ) : detail.isLoadingError ? (
        <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
      ) : (
        <MonthBody detail={detail.data} />
      )}
    </div>
  );
}

function MonthBody({ detail }: { detail: MonthDetail }) {
  if (detail.imported) return <ImportedMonth detail={detail} imported={detail.imported} />;
  if (!detail.tally) return null;
  const live = { ...detail, tally: detail.tally };
  return detail.status === 'locked' ? (
    <MonthReviewView detail={live} />
  ) : (
    <OpenMonthView detail={live} />
  );
}
