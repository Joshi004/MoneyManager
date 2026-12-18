import { addMonths, currentMonth, type MonthDetail } from '@mm/core';
import { CalendarCheckIcon, ChevronRightIcon, LockIcon, LockOpenIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { UnlockMonthDialog } from '@/components/month-lock';
import { PageHeader, SectionTitle } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { CategoryList, LegacyCard, TallyCard } from '@/components/tally';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/misc';
import { useMonth, useMonths, useSettings } from '@/data';
import { monthLabel, shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { useGapLabel } from '@/lib/gap-label';
import { cn } from '@/lib/utils';

/** More → Month close: every recent month with its status (SPEC §6.4). */
export function MonthsPage() {
  const months = useMonths();
  const money = useMoney();
  const base = useSettings().data?.baseCurrency ?? 'INR';
  const last = addMonths(currentMonth(), -1);
  const lastItem = months.data?.find((m) => m.month === last);

  return (
    <div>
      <PageHeader title="Month close" back="/more" />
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
                <span className="flex-1">
                  <span className="block font-medium">{monthLabel(m.month)}</span>
                  <span className="block text-sm text-muted-foreground">
                    {m.headline
                      ? `Spent ${money(m.headline.countedExpense, base)} · unaccounted ${money(m.headline.unaccountedSpend, base)}`
                      : 'Not closed'}
                  </span>
                </span>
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

/** One month: tally, sheet figures, categories, notes; lock state with Unlock. */
export function MonthPage() {
  const { month = '' } = useParams();
  const detail = useMonth(month);
  return (
    <div>
      <PageHeader title={monthLabel(month)} back="/months" />
      {detail.isPending ? (
        <LoadingList rows={6} />
      ) : detail.isLoadingError ? (
        <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
      ) : (
        <MonthSummary detail={detail.data} />
      )}
    </div>
  );
}

function MonthSummary({ detail }: { detail: MonthDetail }) {
  const money = useMoney();
  const gapLabel = useGapLabel();
  const [unlocking, setUnlocking] = useState(false);
  const { tally } = detail;
  const locked = detail.status === 'locked';

  return (
    <div>
      <Card className="flex items-center gap-3 p-4">
        {locked ? (
          <LockIcon className="size-5 text-muted-foreground" />
        ) : (
          <LockOpenIcon className="size-5 text-muted-foreground" />
        )}
        <span className="flex-1 text-sm">
          {locked
            ? `Locked${detail.lockedAt ? ` on ${shortDate(detail.lockedAt.slice(0, 10))}` : ''}`
            : detail.ended
              ? 'Open: not closed yet'
              : 'This month hasn’t ended yet (draft figures)'}
        </span>
        {locked ? (
          <Button variant="outline" size="sm" onClick={() => setUnlocking(true)}>
            Unlock month
          </Button>
        ) : detail.ended ? (
          <Button asChild size="sm">
            <Link to={`/months/${detail.month}/close`}>Close month</Link>
          </Button>
        ) : null}
      </Card>
      <UnlockMonthDialog month={detail.month} open={unlocking} onOpenChange={setUnlocking} />

      <SectionTitle>Accounts</SectionTitle>
      <Card className="divide-y">
        {tally.accounts.map((r) => (
          <div
            key={r.accountId}
            className="flex items-center gap-3 px-4 py-2"
            data-testid="month-account"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{r.name}</span>
              <span
                className={cn(
                  'block text-sm text-muted-foreground',
                  r.unaccounted !== null && r.unaccounted !== 0 && 'text-destructive',
                )}
              >
                {gapLabel(r)}
              </span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <span className="block">{money(r.actual ?? r.expected, r.currency)}</span>
              <span className="block text-xs text-muted-foreground">
                {r.actual === null ? 'expected' : `expected ${money(r.expected, r.currency)}`}
              </span>
            </span>
          </div>
        ))}
      </Card>

      <SectionTitle>Tally</SectionTitle>
      <TallyCard tally={tally} />

      <SectionTitle>Sheet figures</SectionTitle>
      <LegacyCard tally={tally} />

      <SectionTitle>Spending by category</SectionTitle>
      <CategoryList items={tally.spendingByCategory} currency={tally.baseCurrency} />
      <SectionTitle>Income by category</SectionTitle>
      <CategoryList items={tally.incomeByCategory} currency={tally.baseCurrency} />

      {detail.notes ? (
        <>
          <SectionTitle>Notes</SectionTitle>
          <Card className="p-4 text-sm whitespace-pre-wrap">{detail.notes}</Card>
        </>
      ) : null}
      {detail.unlockLog.length > 0 ? (
        <>
          <SectionTitle>Unlocked</SectionTitle>
          <Card className="divide-y text-sm">
            {detail.unlockLog.map((u) => (
              <div key={u.at} className="px-4 py-2">
                <span className="text-muted-foreground">{shortDate(u.at.slice(0, 10))}: </span>
                {u.reason}
              </div>
            ))}
          </Card>
        </>
      ) : null}
    </div>
  );
}
