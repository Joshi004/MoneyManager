import { LockIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label, Textarea } from '@/components/ui/input';
import { ApiError, useUnlockMonth } from '@/data';
import { monthLabel } from '@/lib/dates';

/** "Unlock month": asks for the reason, which is kept in the month's log (SPEC §6.4). */
export function UnlockMonthDialog({
  month,
  open,
  onOpenChange,
}: {
  month: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const unlock = useUnlockMonth(month);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Give a reason for unlocking');
      return;
    }
    try {
      await unlock.mutateAsync(reason.trim());
      toast.success(`${monthLabel(month)} unlocked`);
      setReason('');
      onOpenChange(false);
    } catch (err) {
      if (err instanceof ApiError && err.field === 'reason') setError(err.message);
      else toast.error(err instanceof Error ? err.message : 'Could not unlock');
    }
  }

  return (
    <Dialog
      open={open}
      dirty={reason.trim() !== ''}
      onOpenChange={(o) => {
        // Closed without unlocking: the reason typed is dropped.
        if (!o) {
          setReason('');
          setError(undefined);
        }
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Unlock {monthLabel(month)}?</DialogTitle>
          <DialogDescription>
            Its transactions and balances can change again. Lock it again when you're done.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="unlock-reason">Reason</Label>
            <Textarea
              id="unlock-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(undefined);
              }}
              placeholder="e.g. Forgot a cash spend"
              aria-invalid={Boolean(error)}
            />
            <FieldError>{error}</FieldError>
          </div>
          <Button type="submit" className="w-full" disabled={unlock.isPending}>
            {unlock.isPending ? 'Unlocking…' : 'Unlock month'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Shown on a transaction in a locked month: it can't change until the month is unlocked. */
export function LockedMonthBanner({ month }: { month: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      role="status"
      className="mb-4 flex items-center gap-3 rounded-xl border bg-secondary px-3 py-2 text-sm"
    >
      <LockIcon className="size-4 shrink-0 text-muted-foreground" />
      <span className="flex-1">{monthLabel(month)} is locked, so this can't be changed.</span>
      {/* Inside the Edit form: without its type it would submit the form. */}
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        Unlock month
      </Button>
      <UnlockMonthDialog month={month} open={open} onOpenChange={setOpen} />
    </div>
  );
}
