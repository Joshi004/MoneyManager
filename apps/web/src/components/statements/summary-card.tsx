import { CircleCheckIcon } from 'lucide-react';
import type * as React from 'react';
import { InstitutionLogo } from '@/components/institution-logo';
import { Card } from '@/components/ui/misc';
import { accountDetail, cardAmount } from '@/lib/accounts';
import { shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { countsText, periodText, type Review, type ReviewView } from '@/lib/statements';

/** The account, the period, what each row turned out to be, and whether the file adds up. */
export function SummaryCard({
  review,
  view,
  actions,
}: {
  review: Review;
  view: ReviewView;
  actions: React.ReactNode;
}) {
  const money = useMoney();
  const { account, statement } = review;
  const closing = cardAmount(statement.kind === 'card', statement.closing);
  const label = { Outstanding: 'outstanding', 'In credit': 'in credit' };
  return (
    <Card className="space-y-3 p-4" data-testid="statement-summary">
      <div className="flex items-start gap-3">
        <InstitutionLogo account={account} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-headline font-semibold">{account.name}</p>
          <p className="truncate text-subhead text-muted-foreground">{accountDetail(account)}</p>
        </div>
        {actions}
      </div>
      <div>
        <p className="font-medium">{periodText(statement.from, statement.to)}</p>
        <p className="text-subhead text-muted-foreground" data-testid="statement-counts">
          {countsText(view)}
        </p>
      </div>
      <p className="flex gap-2 text-footnote text-muted-foreground">
        <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-income-strong" />
        {statement.check === 'full'
          ? `The figures add up: ${money(closing.minor, statement.currency)} ${closing.label ? label[closing.label] : 'balance'} on ${shortDate(statement.to)}.`
          : 'Every running balance follows from the one before. This bank prints no totals to check against.'}
      </p>
    </Card>
  );
}
