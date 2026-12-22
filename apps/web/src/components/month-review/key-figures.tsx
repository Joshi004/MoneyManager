import type { Compared, ReviewFigures } from '@mm/core';
import type { ReactNode } from 'react';
import { Money } from '@/components/money';
import { ChangeLine } from '@/components/stats/change-line';
import { Card } from '@/components/ui/misc';
import { monthShortName } from '@/lib/month-review';
import { changeView } from '@/lib/stats-view';

/**
 * The review's key figures (UX_PLAN U14.3, decision 12): Income, Spent, Saved and the change in
 * Net worth, each against the month before ("▲ 4 % vs Oct") and the 12-month average. Whole
 * units; the change is neutral (an arrow and a word, never a colour that praises or blames).
 * Two columns on phones, four once the card is wide enough.
 */
export function ReviewKeyFigures({ figures, base }: { figures: ReviewFigures; base: string }) {
  const against = `vs ${monthShortName(figures.previousMonth)}`;
  const change = (c: Compared) => {
    const v = changeView(c.changeBp, 'up');
    return v ? <ChangeLine change={{ ...v, tone: 'neutral' }} against={against} /> : null;
  };
  const average = (c: Compared, signed = false) =>
    c.average === null ? null : (
      <Hint>
        avg <Money minor={c.average} currency={base} format="whole" signed={signed} />
      </Hint>
    );
  const amount = (c: Compared, signed = false) =>
    c.value === null ? (
      '–'
    ) : (
      <Money minor={c.value} currency={base} format="whole" signed={signed} />
    );
  const nw = figures.netWorthChange;

  return (
    <Card className="@container p-4" aria-label="Key figures" data-testid="review-figures">
      <div className="grid grid-cols-2 gap-x-4 gap-y-4 @2xl:grid-cols-4">
        <Tile label="Income" value={amount(figures.income)}>
          {change(figures.income)}
          {average(figures.income)}
        </Tile>
        <Tile label="Spent" value={amount(figures.spending)}>
          {change(figures.spending)}
          {average(figures.spending)}
        </Tile>
        <Tile label="Saved" value={amount(figures.saved)}>
          {figures.savingsRateBp !== null && figures.savingsRateBp >= 0 ? (
            <Hint>{Math.round(figures.savingsRateBp / 100)} % of income</Hint>
          ) : null}
          {change(figures.saved)}
          {average(figures.saved)}
        </Tile>
        <Tile label="Net worth" value={amount(nw, true)}>
          {nw.value === null ? (
            <Hint>needs the month-end of {monthShortName(figures.previousMonth)}</Hint>
          ) : nw.previous !== null ? (
            <Hint>
              {monthShortName(figures.previousMonth)}:{' '}
              <Money minor={nw.previous} currency={base} format="whole" signed />
            </Hint>
          ) : null}
          {average(nw, true)}
        </Tile>
      </div>
    </Card>
  );
}

function Tile({
  label,
  value,
  children,
}: {
  label: string;
  value: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <p className="text-footnote text-muted-foreground">{label}</p>
      <p className="text-title font-semibold whitespace-nowrap tabular-nums">{value}</p>
      {children}
    </div>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="text-footnote text-muted-foreground tabular-nums">{children}</p>;
}
