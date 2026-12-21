import { addMonths, currentMonth, type ImportedMonthView, type MonthDetail } from '@mm/core';
import { CalendarCheckIcon, ChevronRightIcon, LockIcon, LockOpenIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Link, useParams } from 'react-router';
import { UnlockMonthDialog } from '@/components/month-lock';
import { LargeTitleHeader, SectionTitle } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { CategoryList, ImportedFiguresCard, LegacyCard, TallyCard } from '@/components/tally';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/misc';
import { useLockMonth, useMonth, useMonths, useSettings } from '@/data';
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

/** One month: tally, sheet figures, categories, notes; lock state with Unlock. */
export function MonthPage() {
  const { month = '' } = useParams();
  const detail = useMonth(month);
  return (
    <div>
      <LargeTitleHeader title={monthLabel(month)} back="/months" />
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
  if (detail.imported) return <ImportedMonth detail={detail} imported={detail.imported} />;
  if (!tally) return null;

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

      <NotesAndLog detail={detail} />
    </div>
  );
}

function NotesAndLog({ detail }: { detail: MonthDetail }) {
  return (
    <>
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
    </>
  );
}

/**
 * An imported month (SPEC §6.5): the cash sheet's figures and balances, and spending by category
 * from the imported transactions. Unlocking allows edits; locking again keeps the sheet's figures.
 */
function ImportedMonth({ detail, imported }: { detail: MonthDetail; imported: ImportedMonthView }) {
  const money = useMoney();
  const [unlocking, setUnlocking] = useState(false);
  const lock = useLockMonth(detail.month);
  const locked = detail.status === 'locked';
  const base = imported.baseCurrency;

  async function lockAgain() {
    try {
      await lock.mutateAsync({});
      toast.success(`${monthLabel(detail.month)} locked`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not lock');
    }
  }

  return (
    <div>
      <Card className="flex items-center gap-3 p-4">
        {locked ? (
          <LockIcon className="size-5 text-muted-foreground" />
        ) : (
          <LockOpenIcon className="size-5 text-muted-foreground" />
        )}
        <span className="flex-1 text-sm">
          Imported from the cash sheet · {locked ? 'locked' : 'unlocked for edits'}
        </span>
        {locked ? (
          <Button variant="outline" size="sm" onClick={() => setUnlocking(true)}>
            Unlock month
          </Button>
        ) : (
          <Button size="sm" onClick={lockAgain} disabled={!detail.canLock || lock.isPending}>
            Lock month
          </Button>
        )}
      </Card>
      <UnlockMonthDialog month={detail.month} open={unlocking} onOpenChange={setUnlocking} />

      {imported.combinedInto ? (
        <Card className="mt-4 p-4 text-sm" data-testid="combined-into">
          The sheet has no row for this month: its figures are part of{' '}
          <Link className="font-medium underline" to={`/months/${imported.combinedInto}`}>
            {monthLabel(imported.combinedInto)}
          </Link>
          .
        </Card>
      ) : null}
      {imported.combinedFrom.length > 0 ? (
        <p className="mt-3 text-sm text-muted-foreground" data-testid="combined-from">
          Includes {imported.combinedFrom.map(monthLabel).join(', ')}: the sheet has one row for
          both.
        </p>
      ) : null}

      {imported.figures ? (
        <>
          <SectionTitle>Sheet figures</SectionTitle>
          <ImportedFiguresCard figures={imported.figures} currency={base} />
        </>
      ) : null}

      {imported.snapshots.length > 0 ? (
        <>
          <SectionTitle>Balances</SectionTitle>
          <Card className="divide-y">
            {imported.snapshots.map((s) => (
              <div
                key={s.accountId}
                className="flex items-center gap-3 px-4 py-2"
                data-testid="month-account"
              >
                <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="block">{money(s.balance, s.currency)}</span>
                  {s.currency !== base && s.baseBalance !== null ? (
                    <span className="block text-xs text-muted-foreground">
                      ≈ {money(s.baseBalance, base)}
                    </span>
                  ) : null}
                </span>
              </div>
            ))}
          </Card>
        </>
      ) : null}

      {imported.combinedInto ? null : (
        <>
          <SectionTitle>Spending by category</SectionTitle>
          <CategoryList items={imported.spendingByCategory} currency={base} />
        </>
      )}

      <NotesAndLog detail={detail} />
    </div>
  );
}
