import type { ImportedMonthView, MonthDetail } from '@mm/core';
import { LockIcon, LockOpenIcon } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { SyncFirst } from '@/components/sync-first';
import { CategoryList, ImportedFiguresCard } from '@/components/tally';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { useLockMonth } from '@/data';
import { monthLabel } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { useSyncFirst } from '@/lib/sync-first';
import { DetailHeading, MonthNotes, UnlockLog } from './month-details';

/**
 * An imported month (SPEC §6.5; UX_PLAN U14.3): the cash sheet's figures first, then the
 * balances and spending by category from the imported transactions. No review: the sheet has
 * totals only. Locked, it unlocks from the header's ⋯; unlocked, **Lock month** locks it again
 * and keeps the sheet's figures.
 */
export function ImportedMonth({
  detail,
  imported,
}: {
  detail: MonthDetail;
  imported: ImportedMonthView;
}) {
  const money = useMoney();
  const lock = useLockMonth(detail.month);
  const block = useSyncFirst();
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
    <div className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center gap-3 px-1">
        {locked ? (
          <LockIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        ) : (
          <LockOpenIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        )}
        <span className="flex-1 text-subhead text-muted-foreground">
          Imported from the cash sheet · {locked ? 'locked' : 'unlocked for edits'}
        </span>
        {locked ? null : (
          <Button
            size="sm"
            onClick={lockAgain}
            disabled={!detail.canLock || lock.isPending || block !== null}
          >
            Lock month
          </Button>
        )}
      </div>
      {!locked && detail.canLock ? <SyncFirst block={block} needs="Locking a month" /> : null}

      {imported.combinedInto ? (
        <Card className="p-4 text-body" data-testid="combined-into">
          The sheet has no row for this month: its figures are part of{' '}
          <Link
            className="font-medium text-primary underline"
            to={`/months/${imported.combinedInto}`}
          >
            {monthLabel(imported.combinedInto)}
          </Link>
          .
        </Card>
      ) : null}
      {imported.combinedFrom.length > 0 ? (
        <p className="px-1 text-subhead text-muted-foreground" data-testid="combined-from">
          Includes {imported.combinedFrom.map(monthLabel).join(', ')}: the sheet has one row for
          both.
        </p>
      ) : null}

      <div>
        {imported.figures ? (
          <>
            <DetailHeading>Sheet figures</DetailHeading>
            <ImportedFiguresCard figures={imported.figures} currency={base} />
          </>
        ) : null}

        {imported.snapshots.length > 0 ? (
          <>
            <DetailHeading>Balances</DetailHeading>
            <ul role="list" className="overflow-hidden rounded-2xl bg-card pointer-fine:border">
              {imported.snapshots.map((s) => (
                <li
                  key={s.accountId}
                  className="flex min-h-11 items-center gap-3 px-4 py-2 not-first:border-t pointer-fine:px-3"
                  data-testid="month-account"
                >
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <span className="shrink-0 text-right tabular-nums">
                    <span className="block whitespace-nowrap">{money(s.balance, s.currency)}</span>
                    {s.currency !== base && s.baseBalance !== null ? (
                      <span className="block text-footnote whitespace-nowrap text-muted-foreground">
                        ≈ {money(s.baseBalance, base)}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        {imported.combinedInto ? null : (
          <>
            <DetailHeading>Spending by category</DetailHeading>
            <CategoryList items={imported.spendingByCategory} currency={base} />
          </>
        )}

        {detail.unlockLog.length > 0 ? (
          <>
            <DetailHeading>Unlocked</DetailHeading>
            <UnlockLog detail={detail} />
          </>
        ) : null}
      </div>
      <MonthNotes notes={detail.notes} />
    </div>
  );
}
