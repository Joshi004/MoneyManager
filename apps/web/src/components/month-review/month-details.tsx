import { scaledToDecimal, type MonthDetail, type MonthTally } from '@mm/core';
import { clsx } from 'clsx';
import type * as React from 'react';
import { InstitutionLogo } from '@/components/institution-logo';
import { CategoryList, LegacyCard, TallyCard } from '@/components/tally';
import { Card } from '@/components/ui/misc';
import { Disclosure } from '@/components/ui/disclosure';
import { useAccounts } from '@/data';
import { owedBalanceText } from '@/lib/accounts';
import { shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { useGapLabel } from '@/lib/gap-label';

const RATE_SOURCE = { fetched: 'fetched', latest: 'latest rate', owner: 'entered by you' } as const;

/** A heading inside Details (the look of a grouped list's heading). */
export function DetailHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mt-5 mb-1.5 px-4 text-footnote font-medium text-muted-foreground uppercase first:mt-1 pointer-fine:px-3">
      {children}
    </h3>
  );
}

/**
 * A month's tables (UX_PLAN U14.3): accounts with their actual and expected balances, the tally,
 * the old sheet's figures, the month-end rates, spending and income by category and the unlock
 * log, in one disclosure **Details**: collapsed under a review, open on an open month's page.
 */
export function MonthDetails({
  detail,
  tally,
  defaultOpen = false,
}: {
  detail: MonthDetail;
  tally: MonthTally;
  defaultOpen?: boolean;
}) {
  return (
    <Disclosure
      title="Details"
      summary="Accounts, tally, sheet figures, rates, categories"
      defaultOpen={defaultOpen}
      className="bg-transparent [&>div]:px-0 [&>div]:pt-2 [&>summary]:bg-card pointer-fine:[&>summary]:border"
      data-testid="month-details"
    >
      <DetailHeading>Accounts</DetailHeading>
      <AccountRows tally={tally} />

      <DetailHeading>Tally</DetailHeading>
      <TallyCard tally={tally} />

      <DetailHeading>Sheet figures</DetailHeading>
      <LegacyCard tally={tally} />

      {detail.rates.length > 0 ? (
        <>
          <DetailHeading>Exchange rates</DetailHeading>
          <Card className="divide-y divide-border py-1">
            {detail.rates.map((r) => (
              <div
                key={r.currency}
                className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 pointer-fine:min-h-9 pointer-fine:px-3"
              >
                <span className="min-w-0">
                  {r.currency}
                  {r.closingSource ? (
                    <span className="block text-footnote text-muted-foreground">
                      {r.closingRateDate ? `rate of ${shortDate(r.closingRateDate)}, ` : ''}
                      {RATE_SOURCE[r.closingSource]}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 tabular-nums">
                  {r.closingRate === null ? '–' : scaledToDecimal(r.closingRate, 4)}
                </span>
              </div>
            ))}
          </Card>
        </>
      ) : null}

      <DetailHeading>Spending by category</DetailHeading>
      <CategoryList items={tally.spendingByCategory} currency={tally.baseCurrency} />
      <DetailHeading>Income by category</DetailHeading>
      <CategoryList items={tally.incomeByCategory} currency={tally.baseCurrency} />

      {detail.unlockLog.length > 0 ? (
        <>
          <DetailHeading>Unlocked</DetailHeading>
          <UnlockLog detail={detail} />
        </>
      ) : null}
    </Disclosure>
  );
}

/** Each account's actual balance against the expected one, with the gap in words. */
function AccountRows({ tally }: { tally: MonthTally }) {
  const money = useMoney();
  const gapLabel = useGapLabel();
  const accounts = useAccounts().data ?? [];
  if (tally.accounts.length === 0) {
    return <p className="px-4 text-subhead text-muted-foreground">No accounts this month</p>;
  }
  return (
    <ul role="list" className="overflow-hidden rounded-2xl bg-card pointer-fine:border">
      {tally.accounts.map((r) => {
        const account = accounts.find((a) => a.id === r.accountId);
        const gap = r.unaccounted !== null && r.unaccounted !== 0;
        return (
          <li
            key={r.accountId}
            className="flex min-h-11 items-center gap-3 px-4 py-2 not-first:border-t pointer-fine:px-3"
            data-testid="month-account"
          >
            <InstitutionLogo
              size={32}
              account={{ type: r.type, institution: account?.institution ?? null, name: r.name }}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{r.name}</span>
              <span
                className={clsx(
                  'block text-footnote',
                  gap ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {gapLabel(r)}
              </span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <span className="block whitespace-nowrap">
                {r.type === 'lent'
                  ? owedBalanceText(r.actual ?? r.expected, r.currency, money)
                  : money(r.actual ?? r.expected, r.currency)}
              </span>
              <span className="block text-footnote whitespace-nowrap text-muted-foreground">
                {r.actual === null ? 'expected' : `expected ${money(r.expected, r.currency)}`}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** When and why the month was unlocked. */
export function UnlockLog({ detail }: { detail: MonthDetail }) {
  return (
    <Card className="divide-y divide-border py-1 text-subhead">
      {detail.unlockLog.map((u) => (
        <div key={u.at} className="px-4 py-2 pointer-fine:px-3">
          <span className="text-muted-foreground">{shortDate(u.at.slice(0, 10))}: </span>
          {u.reason}
        </div>
      ))}
    </Card>
  );
}

/** The notes kept with the lock, above Details. */
export function MonthNotes({ notes }: { notes: string | null }) {
  if (!notes) return null;
  return (
    <Card className="p-4 pointer-fine:p-3" aria-label="Notes" data-testid="month-notes">
      <p className="text-footnote font-medium text-muted-foreground uppercase">Notes</p>
      <p className="mt-1 text-body whitespace-pre-wrap">{notes}</p>
    </Card>
  );
}
