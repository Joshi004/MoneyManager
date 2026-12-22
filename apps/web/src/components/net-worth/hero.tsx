import { clsx } from 'clsx';
import { useMoney } from '@/lib/format';
import { changeText, monthEndLabel } from '@/lib/net-worth';

/**
 * Today's net worth (SPEC §6.6, v0.41; UX_PLAN U11.3): the figure in whole units, its change
 * since the latest stored month-end ("▲ ₹1,85,000 (1.5 %) since 30 Nov"; left out when none is
 * stored), "prices and rates as of 20 Dec", and notes for what isn't counted or is estimated.
 */
export function NetWorthHero({
  total,
  base,
  since,
  asOf,
  unconverted = 0,
  estimated = 0,
}: {
  total: number;
  base: string;
  /** The latest stored month-end net worth before this month. */
  since: { month: string; value: number } | null;
  /** "prices and rates as of 20 Dec", or null. */
  asOf: string | null;
  /** Accounts without an exchange rate (left out). */
  unconverted?: number;
  /** Held instruments without a current price, counted at an estimate (SPEC v0.42). */
  estimated?: number;
}) {
  const money = useMoney();
  const change = since ? changeText(total - since.value, since.value) : null;
  const notes = [
    estimated > 0
      ? `${estimated} ${estimated === 1 ? 'holding' : 'holdings'} valued at an estimate (month-end price or cost).`
      : null,
    unconverted > 0
      ? `${unconverted} ${unconverted === 1 ? 'account has' : 'accounts have'} no exchange rate yet.`
      : null,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-1 px-1 pb-4">
      <p
        className="text-[2.25rem] leading-tight font-bold tracking-tight whitespace-nowrap tabular-nums"
        data-testid="net-worth-total"
      >
        {money(total, base, { whole: true })}
      </p>
      {change || asOf ? (
        <p className="flex flex-wrap items-baseline gap-x-1.5 text-subhead text-muted-foreground">
          {change && since ? (
            <span data-testid="net-worth-change">
              {change.direction === 'none' ? (
                <>No change since {monthEndLabel(since.month)}</>
              ) : (
                <>
                  <span
                    className={clsx(
                      'font-medium whitespace-nowrap tabular-nums',
                      change.direction === 'up' ? 'text-income-strong' : 'text-foreground',
                    )}
                  >
                    <span aria-hidden>{change.arrow} </span>
                    <span className="sr-only">{change.direction === 'up' ? 'Up' : 'Down'} </span>
                    {money(change.amount, base, { whole: true })}
                    {change.percent ? ` (${change.percent})` : ''}
                  </span>{' '}
                  since {monthEndLabel(since.month)}
                </>
              )}
            </span>
          ) : null}
          {change && asOf ? <span aria-hidden>·</span> : null}
          {asOf ? <span>{asOf}</span> : null}
        </p>
      ) : null}
      {notes.length > 0 ? (
        <p className="text-footnote text-muted-foreground" data-testid="net-worth-notes">
          {notes.join(' ')}
        </p>
      ) : null}
    </div>
  );
}
