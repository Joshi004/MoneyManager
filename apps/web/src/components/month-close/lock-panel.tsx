import type { CloseProgress, LiveMonthDetail } from '@mm/core';
import { LockIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { SyncFirst } from '@/components/sync-first';
import { Button } from '@/components/ui/button';
import { Label, Textarea } from '@/components/ui/input';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { useLockMonth } from '@/data';
import { monthLabel } from '@/lib/dates';
import { remainingText } from '@/lib/month-close';
import { useSyncFirst } from '@/lib/sync-first';

/**
 * Lock (UX_PLAN U14.2): "Lock November 2026", available once every balance, rate and price is in
 * and no gap is left (SPEC §6.4 v0.45), with what's left under it until then. It opens a small
 * sheet with optional notes; once locked, the month's page replaces the checklist. Entries waiting
 * on this device go first (SPEC §7.4): a locked month would refuse them.
 */
export function LockPanel({
  detail,
  progress,
  onLocking,
}: {
  detail: LiveMonthDetail;
  progress: CloseProgress;
  /**
   * Set while locking: the page keeps showing the checklist (and this sheet) when the month
   * turns locked, until the navigation to the month's page has replaced the sheet's entry.
   */
  onLocking: (locking: boolean) => void;
}) {
  const navigate = useNavigate();
  const lock = useLockMonth(detail.month);
  const block = useSyncFirst();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState(detail.notes ?? '');
  const hintId = useId();
  const label = monthLabel(detail.month);
  const left = remainingText(progress);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (block) return;
    onLocking(true);
    try {
      await lock.mutateAsync({ notes });
      toast.success(`${label} locked`);
      // The sheet stays open: the replace takes over its history entry (use-back-to-close).
      void navigate(`/months/${detail.month}`, { replace: true });
    } catch (err) {
      onLocking(false);
      toast.error(err instanceof Error ? err.message : 'Could not lock');
    }
  }

  return (
    <div className="space-y-2">
      {progress.canLock ? <SyncFirst block={block} needs="Locking a month" /> : null}
      <Button
        size="lg"
        className="w-full"
        disabled={!progress.canLock || block !== null}
        aria-describedby={left ? hintId : undefined}
        onClick={() => setOpen(true)}
      >
        <LockIcon />
        Lock {label}
      </Button>
      {left ? (
        <p id={hintId} className="text-center text-subhead text-muted-foreground">
          {left}
        </p>
      ) : null}
      <ResponsivePanel open={open} onOpenChange={setOpen}>
        <PanelContent>
          <PanelHeader>
            <PanelTitle>Lock {label}?</PanelTitle>
            <PanelDescription>
              Locking stores this month's figures. Its transactions and balances can't change until
              you unlock it.
            </PanelDescription>
          </PanelHeader>
          {detail.lockBlockers.length > 0 ? (
            <div role="alert" className="space-y-1 rounded-xl bg-destructive/5 p-3 text-subhead">
              {detail.lockBlockers.map((b) => (
                <p key={b}>{b}</p>
              ))}
            </div>
          ) : null}
          <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="close-notes">Notes (optional)</Label>
              <Textarea
                id="close-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Paid the annual insurance"
              />
            </div>
            <SyncFirst block={block} needs="Locking a month" />
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={lock.isPending || block !== null}
            >
              <LockIcon />
              {lock.isPending ? 'Locking…' : 'Lock month'}
            </Button>
          </form>
        </PanelContent>
      </ResponsivePanel>
    </div>
  );
}
