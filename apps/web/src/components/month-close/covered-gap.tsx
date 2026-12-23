import { monthOf, type CoveredGap, type TallyAccountRow } from '@mm/core';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useMoveGap, useUndoMoveGap } from '@/data';
import { monthLabel, monthName, shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { coveredText } from '@/lib/month-close';

/**
 * A gap that a later entry already covers (SPEC §6.4, v0.58): what covers it, and one action that
 * moves it to this month, with Undo. Shown in place of Find it and Record, which would count the
 * same money twice.
 */
export function CoveredGapNote({
  month,
  row,
  covered,
}: {
  month: string;
  row: TallyAccountRow;
  covered: CoveredGap;
}) {
  const money = useMoney();
  const move = useMoveGap(month);
  const undoMove = useUndoMoveGap(month);
  const { entry, remaining } = covered;
  const amount = money(Math.abs(row.unaccounted ?? 0), row.currency);
  const movable = remaining !== null && !entry.locked;

  async function moveHere() {
    try {
      const created = await move.mutateAsync({ accountId: row.accountId, entryId: entry.id });
      const undo = async () => {
        try {
          await undoMove.mutateAsync({ entryId: entry.id, transactionId: created.id });
          toast.success(`${amount} is back on ${shortDate(entry.date)}`);
        } catch (e) {
          toast.error(e instanceof Error ? e.message : 'Could not undo');
        }
      };
      toast.success(`${amount} moved to ${monthLabel(month)}`, {
        duration: 8000,
        action: { label: 'Undo', onClick: () => void undo() },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not move it');
    }
  }

  return (
    <div className="space-y-2 rounded-xl bg-muted px-3 py-3 text-subhead" data-testid="covered-gap">
      <p>{coveredText(covered, row, month, money)}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {movable ? (
          <Button size="sm" disabled={move.isPending} onClick={() => void moveHere()}>
            {move.isPending ? 'Moving…' : `Move ${amount} to ${monthName(month)}`}
          </Button>
        ) : null}
        <Link
          to={entry.locked ? `/months/${monthOf(entry.date)}` : `/transactions/${entry.id}`}
          className="relative font-medium underline underline-offset-4 tap-target"
        >
          {entry.locked ? `Open ${monthLabel(monthOf(entry.date))}` : 'Open the entry'}
        </Link>
      </div>
    </div>
  );
}
