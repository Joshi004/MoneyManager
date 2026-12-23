import { cn } from '@/lib/utils';
import type { NetWorthComposition, WealthClass } from '@mm/core';
import { Money } from '@/components/money';
import { Row, rowItemClass } from '@/components/ui/grouped-list';
import { Card, CardTitle } from '@/components/ui/misc';
import { useMoney } from '@/lib/format';
import { CLASS_COLOR, CLASS_LABEL, CLASS_LINK, shareText, wholePercents } from '@/lib/net-worth';
import { percentText, wholeIsZero } from '@/lib/money-display';

/** A portfolio type's figures for the Stocks and Mutual funds rows. */
export interface TypeTotals {
  invested: number;
  unrealizedPnl: number;
  growthBp: number | null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * What net worth is made of (SPEC §6.6, v0.41; UX_PLAN U11.3): the assets as one 100 % bar in the
 * class colours, card debt as its own bar on the same scale, then a row per class with its value
 * and share, each opening Accounts at its group or Investments at its type. Classes worth nothing
 * are left out, except Cash.
 */
export function Composition({
  composition,
  base,
  portfolio,
}: {
  composition: NetWorthComposition;
  base: string;
  /** The portfolio's figures by type, for the Stocks and Mutual funds rows. */
  portfolio?: { stocks: TypeTotals; funds: TypeTotals } | null;
}) {
  const money = useMoney();
  const { assets, owed } = composition;
  const shown = composition.classes.filter((c) => c.class === 'cash' || c.value !== 0);
  const shared = composition.classes.filter((c) => c.shareBp !== null);
  const percents = new Map<WealthClass, number>(
    wholePercents(shared.map((c) => c.shareBp!)).map((p, i) => [shared[i]!.class, p]),
  );
  const debt = composition.classes.find((c) => c.class === 'debt')!;
  const debtWidth = assets > 0 && debt.value > 0 ? Math.min(100, (debt.value / assets) * 100) : 0;
  const barLabel = shared
    .map((c) => `${CLASS_LABEL[c.class]} ${shareText(percents.get(c.class)!, c.shareBp!)}`)
    .join(', ');

  const detail = (cls: WealthClass, count: number | null) => {
    if (cls === 'stocks' || cls === 'funds') {
      const t = cls === 'stocks' ? portfolio?.stocks : portfolio?.funds;
      if (!t) return null;
      const up = t.unrealizedPnl >= 0;
      return (
        <>
          <span className="block truncate">
            Invested {money(t.invested, base, { whole: true })}
          </span>
          {t.unrealizedPnl !== 0 ? (
            <span className={cn('block truncate', up && 'text-income-strong')}>
              {up ? '▲' : '▼'} {money(Math.abs(t.unrealizedPnl), base, { whole: true })}
              {t.growthBp !== null
                ? ` (${percentText(Math.abs(t.growthBp), { decimals: 1 })})`
                : ''}
            </span>
          ) : null}
        </>
      );
    }
    if (count === null) return null;
    return cls === 'debt' ? plural(count, 'card', 'cards') : plural(count, 'account', 'accounts');
  };

  return (
    <Card className="flex flex-col gap-3 p-4 pointer-fine:p-3" aria-labelledby="nw-composition">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <CardTitle id="nw-composition">What it’s made of</CardTitle>
        <p className="text-subhead text-muted-foreground">
          Assets <Money minor={assets} currency={base} format="whole" className="text-foreground" />
          {owed > 0 ? (
            <>
              {' · '}Owed{' '}
              <Money minor={owed} currency={base} format="whole" className="text-foreground" />
            </>
          ) : null}
        </p>
      </div>

      {shared.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div
            role="img"
            aria-label={barLabel}
            data-testid="nw-assets-bar"
            className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full"
          >
            {shared.map((c) => (
              <span
                key={c.class}
                className="h-full min-w-1 first:rounded-l-full last:rounded-r-full"
                style={{ width: `${c.shareBp! / 100}%`, background: CLASS_COLOR[c.class] }}
              />
            ))}
          </div>
          {debtWidth > 0 ? (
            <div aria-hidden className="h-1.5 w-full">
              <span
                className="block h-full min-w-1 rounded-full"
                style={{ width: `${debtWidth}%`, background: CLASS_COLOR.debt }}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      <ul role="list" className="-mx-4 pointer-fine:-mx-3">
        {shown.map((c) => {
          const pct = percents.get(c.class);
          return (
            <li key={c.class} data-testid={`nw-class-${c.class}`} className={rowItemClass(true)}>
              <Row
                bare
                to={CLASS_LINK[c.class]}
                icon={
                  <span
                    aria-hidden
                    className="size-3 rounded-full"
                    style={{ background: CLASS_COLOR[c.class] }}
                  />
                }
                title={CLASS_LABEL[c.class]}
                detail={detail(c.class, c.count)}
                value={
                  <span className="flex flex-col items-end">
                    <span
                      data-testid="nw-class-value"
                      className="text-body font-medium whitespace-nowrap tabular-nums"
                    >
                      {c.class === 'debt' && c.value > 0 && !wholeIsZero(c.value, base) ? '−' : ''}
                      {money(c.class === 'debt' ? Math.abs(c.value) : c.value, base, {
                        whole: true,
                      })}
                    </span>
                    {pct !== undefined ? (
                      <span className="text-subhead whitespace-nowrap text-muted-foreground tabular-nums">
                        <span className="sr-only">, </span>
                        {shareText(pct, c.shareBp!)}
                      </span>
                    ) : null}
                  </span>
                }
              />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
