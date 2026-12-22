import { addMonths, currentMonth, type MonthDetail } from '@mm/core';
import { CalendarCheckIcon, ChevronRightIcon, LockIcon, LockOpenIcon } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { ImportedMonth } from '@/components/month-review/imported-month';
import { MonthMenu } from '@/components/month-review/month-menu';
import { MonthReviewView } from '@/components/month-review/month-review';
import { OpenMonthView } from '@/components/month-review/open-month';
import { LargeTitleHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/misc';
import { useMonth, useMonths, useSettings } from '@/data';
import { monthLabel } from '@/lib/dates';
import { useMoney } from '@/lib/format';

/** More → Month close: every recent month with its status (SPEC §6.4). */
export function MonthsPage() {
  const months = useMonths();
  const money = useMoney();
  const base = useSettings().data?.baseCurrency ?? 'INR';
  const last = addMonths(currentMonth(), -1);
  const lastItem = months.data?.find((m) => m.month === last);

  return (
    <div>
      <LargeTitleHeader title="Month close" back="/more" />
      {months.isPending ? (
        <LoadingList />
      ) : months.isLoadingError ? (
        <ErrorState error={months.error} onRetry={() => months.refetch()} />
      ) : months.data.length === 0 ? (
        <EmptyState icon={<CalendarCheckIcon className="size-6" />} title="No months to close yet">
          A month can be closed once it has ended.
        </EmptyState>
      ) : (
        <>
          {lastItem?.status === 'open' ? (
            <Button asChild size="lg" className="w-full">
              <Link to={`/months/${last}/close`}>Close {monthLabel(last)}</Link>
            </Button>
          ) : null}
          <Card className="mt-4 divide-y">
            {months.data.map((m) => (
              <Link
                key={m.month}
                to={`/months/${m.month}`}
                className="flex min-h-16 items-center gap-3 px-4 py-2 hover:bg-accent/60"
              >
                {m.status === 'locked' ? (
                  <LockIcon className="size-5 text-muted-foreground" aria-label="Locked" />
                ) : (
                  <LockOpenIcon className="size-5 text-muted-foreground" aria-label="Open" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{monthLabel(m.month)}</span>
                  <span className="block text-sm text-muted-foreground">
                    {m.combinedInto
                      ? `Combined with ${monthLabel(m.combinedInto)}`
                      : m.headline
                        ? `Spent ${money(m.headline.countedExpense, base)} · unaccounted ${money(m.headline.unaccountedSpend, base)}`
                        : 'Not closed'}
                  </span>
                </span>
                {m.kind === 'snapshot_only' ? (
                  <Badge data-testid="month-imported">Imported</Badge>
                ) : null}
                <Badge>{m.status === 'locked' ? 'Locked' : 'Open'}</Badge>
                <ChevronRightIcon className="size-4 text-muted-foreground" />
              </Link>
            ))}
          </Card>
        </>
      )}
    </div>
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
  return (
    <div>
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
