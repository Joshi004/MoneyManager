import { closeProgress, type LiveMonthDetail } from '@mm/core';
import { LockOpenIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { monthLabel, monthName } from '@/lib/dates';
import { closeHref } from '@/lib/month-close';
import { progressLine } from '@/lib/month-review';
import { MonthDetails, MonthNotes } from './month-details';

/**
 * A month that isn't locked (UX_PLAN U14.3, decision 14): once it has ended, where its close
 * stands ("Balances 3 of 9 · Gaps 1") with **Close ‹Month›**; the current month says its figures
 * are a draft. The tables follow, open.
 */
export function OpenMonthView({ detail }: { detail: LiveMonthDetail }) {
  const progress = detail.ended ? closeProgress(detail) : null;
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4 pointer-fine:p-3" data-testid="month-open">
        <p className="flex items-center gap-2 text-body font-medium">
          <LockOpenIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          {detail.ended
            ? 'Not closed yet'
            : `${monthName(detail.month)} hasn’t ended: draft figures`}
        </p>
        {progress ? (
          <p className="text-subhead text-muted-foreground" data-testid="month-progress">
            {progressLine(progress)}
          </p>
        ) : null}
        {detail.ended ? (
          <Button asChild className="self-start">
            <Link to={closeHref(detail.month)}>Close {monthLabel(detail.month)}</Link>
          </Button>
        ) : null}
      </Card>
      <MonthNotes notes={detail.notes} />
      <MonthDetails detail={detail} tally={detail.tally} defaultOpen />
    </div>
  );
}
