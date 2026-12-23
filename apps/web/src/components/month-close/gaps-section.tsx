import type { CloseProgress, LiveMonthDetail, TallyAccountRow } from '@mm/core';
import { CheckIcon, ChevronRightIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { InstitutionLogo } from '@/components/institution-logo';
import { Button } from '@/components/ui/button';
import { useAccounts, useRecordGap } from '@/data';
import { useMoney } from '@/lib/format';
import { differenceText, findItHref } from '@/lib/month-close';
import { CoveredGapNote } from './covered-gap';
import { RecordGapSheet } from './record-gap-sheet';
import { CloseSectionShell } from './section-shell';

/**
 * Gaps (UX_PLAN U14.2): every balance that differs from the expected one. Find it first (Add for
 * that account, dated in the month, over the checklist), Record as unaccounted second (with a
 * reason). An `other` account's gap is its change in value: Record value change, one tap.
 * A gap that a later entry already covers is moved here from it instead (SPEC v0.58).
 * Foreign transactions without a base amount are listed here too.
 */
export function GapsSection({
  detail,
  progress,
}: {
  detail: LiveMonthDetail;
  progress: CloseProgress;
}) {
  const money = useMoney();
  const recordGap = useRecordGap(detail.month);
  const [recording, setRecording] = useState<TallyAccountRow | null>(null);
  const open = new Set(progress.gaps.accountIds);
  const gaps = detail.tally.accounts.filter((r) => open.has(r.accountId));
  const accounts = useAccounts();
  const institutionOf = new Map((accounts.data ?? []).map((a) => [a.id, a.institution]));
  const coveredBy = new Map((detail.coveredGaps ?? []).map((g) => [g.accountId, g]));
  const base = detail.tally.baseCurrency;
  const allEntered = progress.balances.done === progress.balances.total;

  async function recordValueChange(row: TallyAccountRow) {
    try {
      await recordGap.mutateAsync({ accountId: row.accountId });
      toast.success(`Recorded as a value change on ${row.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not record the value change');
    }
  }

  return (
    <CloseSectionShell section="gaps" title="Gaps">
      {gaps.length === 0 && progress.unconverted === 0 ? (
        <p
          data-testid="no-gaps"
          className="flex items-center gap-2 rounded-2xl bg-card px-4 py-3 text-subhead pointer-fine:border"
        >
          <CheckIcon aria-hidden className="size-4 shrink-0 text-income-strong" />
          {allEntered ? 'Nothing to explain: every balance matches.' : 'No gaps so far.'}
        </p>
      ) : (
        <ul
          role="list"
          className="divide-y overflow-hidden rounded-2xl bg-card pointer-fine:border"
        >
          {gaps.map((r) => (
            <li key={r.accountId} data-testid="gap-row" className="space-y-3 px-4 py-3">
              <p className="flex items-center gap-3">
                <InstitutionLogo
                  account={{
                    type: r.type,
                    institution: institutionOf.get(r.accountId) ?? null,
                    name: r.name,
                  }}
                  size={32}
                />
                <span className="min-w-0">
                  <span className="font-medium">{r.name}</span>
                  <span className="text-muted-foreground"> · </span>
                  <span className={r.inTotalCash ? 'text-destructive' : undefined}>
                    {differenceText(r, r.actual!, money)}
                  </span>
                </span>
              </p>
              {coveredBy.has(r.accountId) ? (
                <CoveredGapNote
                  month={detail.month}
                  row={r}
                  covered={coveredBy.get(r.accountId)!}
                />
              ) : r.inTotalCash ? (
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                  <Button asChild>
                    <Link to={findItHref(detail.month, r.accountId)}>Find it</Link>
                  </Button>
                  <Button variant="ghost" onClick={() => setRecording(r)}>
                    Record as unaccounted
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                  <Button disabled={recordGap.isPending} onClick={() => void recordValueChange(r)}>
                    Record value change
                  </Button>
                  <Button asChild variant="ghost">
                    <Link to={findItHref(detail.month, r.accountId)}>Find it</Link>
                  </Button>
                </div>
              )}
            </li>
          ))}
          {progress.unconverted > 0 ? (
            <li>
              <Link
                to={`/transactions?month=${detail.month}`}
                className="flex min-h-11 items-center gap-3 px-4 py-3 hover:bg-accent/60"
              >
                <span className="flex-1">
                  {progress.unconverted === 1
                    ? `1 foreign transaction has no ${base} amount`
                    : `${progress.unconverted} foreign transactions have no ${base} amount`}
                  <span className="block text-subhead text-muted-foreground">
                    Open and save each one
                  </span>
                </span>
                <ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ) : null}
        </ul>
      )}
      <RecordGapSheet
        month={detail.month}
        row={recording}
        onOpenChange={(o) => !o && setRecording(null)}
      />
    </CloseSectionShell>
  );
}
