import { lastDayOfMonth, type TallyAccountRow } from '@mm/core';
import { useState } from 'react';
import { toast } from 'sonner';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Label, Textarea } from '@/components/ui/input';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { ApiError, useRecordGap } from '@/data';
import { shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';

const REASON_MAX = 200;

/**
 * Record as unaccounted (UX_PLAN U14.2, SPEC §6.4 v0.45): the gap becomes an "Unaccounted"
 * expense (or income, when there was more than expected) on the month's last day, with the
 * reason in its note. The reason is required here; the API keeps it optional.
 */
export function RecordGapSheet({
  month,
  row,
  onOpenChange,
}: {
  month: string;
  row: TallyAccountRow | null;
  onOpenChange: (open: boolean) => void;
}) {
  const money = useMoney();
  const recordGap = useRecordGap(month);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  // The row stays on screen while the sheet slides away.
  const [shown, setShown] = useState(row);
  if (row && row !== shown) setShown(row);
  const gap = shown?.unaccounted ?? 0;
  const amount = shown ? money(Math.abs(gap), shown.currency) : '';
  const income = gap < 0;

  function close(open: boolean) {
    if (!open) {
      setReason('');
      setError(undefined);
    }
    onOpenChange(open);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!shown) return;
    const text = reason.trim();
    if (!text) {
      setError('Give a reason');
      return;
    }
    try {
      await recordGap.mutateAsync({ accountId: shown.accountId, reason: text });
      toast.success(`Recorded as Unaccounted on ${shown.name}`);
      close(false);
    } catch (err) {
      if (err instanceof ApiError && err.field === 'reason') setError(err.message);
      else toast.error(err instanceof Error ? err.message : 'Could not record the gap');
    }
  }

  return (
    <ResponsivePanel open={row !== null} onOpenChange={close} dirty={reason.trim() !== ''}>
      <PanelContent>
        <PanelHeader>
          <PanelTitle>
            Record {amount} as unaccounted{income ? ' income' : ''}
          </PanelTitle>
          {shown ? (
            <PanelDescription>
              {income
                ? `Adds ${amount} to ${shown.name} as income in “Unaccounted” on ${shortDate(lastDayOfMonth(month))}, so it shows in your reports.`
                : `Adds ${amount} to ${shown.name}'s spending in “Unaccounted” on ${shortDate(lastDayOfMonth(month))}, so it shows in your reports.`}
            </PanelDescription>
          ) : null}
        </PanelHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="gap-reason">Reason</Label>
            <Textarea
              id="gap-reason"
              value={reason}
              maxLength={REASON_MAX}
              placeholder="e.g. Cash spends I didn't note"
              aria-invalid={Boolean(error)}
              onChange={(e) => {
                setReason(e.target.value);
                setError(undefined);
              }}
            />
            <FieldError>{error}</FieldError>
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={recordGap.isPending}>
            {recordGap.isPending ? 'Recording…' : 'Record as unaccounted'}
          </Button>
        </form>
      </PanelContent>
    </ResponsivePanel>
  );
}
