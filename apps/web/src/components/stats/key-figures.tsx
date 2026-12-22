import { perMonth, type Compared, type StatsSummary } from '@mm/core';
import { clsx } from 'clsx';
import { useId, type ReactNode } from 'react';
import { Money } from '@/components/money';
import { Card } from '@/components/ui/misc';
import { percent, shortMonth } from '@/lib/report-view';
import { changeView } from '@/lib/stats-view';
import { ChangeLine } from './change-line';

/**
 * The key-figures card (UX_PLAN U13.4, decisions 3–6): the period's Income, Spending, Saved,
 * Savings rate and Net worth's change, each against the previous period ("▲ 8 % vs previous 12
 * months") and, for periods under 12 months, the 12-month average. Whole units, never compact
 * (D2). With a filter, only the filtered spending. Each tile's text starts "Income₹90,000".
 * The columns follow the card's own width (two, three, then five), not the window's, so crore
 * figures don't run into each other when the Mac's pane narrows the card.
 */
export function KeyFigures({
  title,
  partialNote,
  summary,
  against,
  currency,
  filtered,
}: {
  /** "Last 12 months", "2026 so far". */
  title: string;
  /** "includes December so far", when the period ends today. */
  partialNote?: string | undefined;
  summary: StatsSummary;
  /** "vs previous 12 months"; null when there is no previous period. */
  against: string | null;
  currency: string;
  filtered: boolean;
}) {
  const s = summary;
  const titleId = useId();
  const average = (c: Compared) =>
    s.averageShown ? (
      c.average === null ? null : (
        <Hint>
          avg <Money minor={c.average} currency={currency} format="whole" />
        </Hint>
      )
    ) : c.value === null || s.elapsed.months + (s.elapsed.partial ? 1 : 0) < 2 ? null : (
      <Hint>
        avg <Money minor={perMonth(c.value, s.elapsed) ?? 0} currency={currency} format="whole" /> a
        month
      </Hint>
    );
  const change = (c: Compared, better: 'up' | 'down') => {
    const v = against ? changeView(c.changeBp, better) : null;
    return v ? <ChangeLine change={v} against={against} /> : null;
  };

  return (
    <Card className="@container p-4" data-testid="report-totals" aria-labelledby={titleId}>
      <h2 id={titleId} className="text-headline font-semibold">
        {title}
      </h2>
      {partialNote ? <p className="text-footnote text-muted-foreground">{partialNote}</p> : null}
      {filtered ? (
        <div className="mt-3 grid gap-4">
          <Tile
            label="Spending with these filters"
            value={
              <span data-testid="filtered-spending">
                <Money minor={s.spending.value ?? 0} currency={currency} format="whole" />
              </span>
            }
          >
            {change(s.spending, 'down')}
            {average(s.spending)}
          </Tile>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 @xl:grid-cols-3 @4xl:grid-cols-5">
          <Tile
            label="Income"
            value={
              <Money
                minor={s.income.value ?? 0}
                currency={currency}
                format="whole"
                className="text-income-strong"
              />
            }
          >
            {change(s.income, 'up')}
            {average(s.income)}
          </Tile>
          <Tile
            label="Spending"
            value={<Money minor={s.spending.value ?? 0} currency={currency} format="whole" />}
          >
            {change(s.spending, 'down')}
            {average(s.spending)}
          </Tile>
          <Tile
            label="Saved"
            value={
              s.saved.value === null ? (
                '–'
              ) : (
                <Money minor={s.saved.value} currency={currency} format="whole" />
              )
            }
          >
            {change(s.saved, 'up')}
            {average(s.saved)}
            <Hint>closed months</Hint>
          </Tile>
          <Tile label="Savings rate" value={percent(s.savingsRate.valueBp)}>
            {against && s.savingsRate.changePts !== null ? (
              <ChangeLine
                change={changeView(s.savingsRate.changePts, 'up', 'pts')!}
                against={against}
              />
            ) : null}
            {s.averageShown && s.savingsRate.averageBp !== null ? (
              <Hint>avg {percent(s.savingsRate.averageBp)}</Hint>
            ) : null}
          </Tile>
          <NetWorthTile summary={s} against={against} currency={currency} />
        </div>
      )}
    </Card>
  );
}

function NetWorthTile({
  summary,
  against,
  currency,
}: {
  summary: StatsSummary;
  against: string | null;
  currency: string;
}) {
  const nw = summary.netWorth;
  const c = nw?.change;
  return (
    <Tile
      label="Net worth"
      className="col-span-2 @xl:col-span-1"
      value={
        c?.value == null ? '–' : <Money minor={c.value} currency={currency} format="whole" signed />
      }
    >
      {nw?.from && nw.to ? (
        <Hint>
          {shortMonth(nw.from)} → {shortMonth(nw.to)}
        </Hint>
      ) : nw?.missing ? (
        <Hint>needs the month-end of {shortMonth(nw.missing)}</Hint>
      ) : (
        <Hint>needs month-end figures</Hint>
      )}
      {against && c && c.previous !== null ? (
        <Hint>
          {previousName(against)}:{' '}
          <Money minor={c.previous} currency={currency} format="whole" signed />
        </Hint>
      ) : null}
      {summary.averageShown && c && c.average !== null ? (
        <Hint>
          avg <Money minor={c.average} currency={currency} format="whole" signed />
        </Hint>
      ) : null}
    </Tile>
  );
}

/** "vs previous 12 months" → "Previous 12 months". */
function previousName(against: string): string {
  const name = against.replace(/^vs /, '');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function Tile({
  label,
  value,
  className,
  children,
}: {
  label: string;
  value: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={clsx('flex min-w-0 flex-col gap-0.5', className)}>
      <p className="text-footnote text-muted-foreground">{label}</p>
      <p className="text-title font-semibold whitespace-nowrap tabular-nums">{value}</p>
      {children}
    </div>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="text-footnote text-muted-foreground tabular-nums">{children}</p>;
}
