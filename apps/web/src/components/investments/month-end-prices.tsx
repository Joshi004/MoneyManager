import type { MonthEndPriceView } from '@mm/core';
import { Disclosure } from '@/components/ui/disclosure';
import { GroupHeading, Row } from '@/components/ui/grouped-list';
import { Card } from '@/components/ui/misc';
import { monthLabel, shortMonthLabel } from '@/lib/dates';
import { useUnits } from '@/lib/format';
import { dayMonth } from '@/lib/net-worth';
import { MONTH_PRICE_SOURCE_LABEL, sparklinePoints } from '@/lib/portfolio';

/** The latest month-end prices listed before "Earlier months". */
const SHOWN = 6;
const W = 320;
const H = 56;

/**
 * A holding's stored month-end prices (UX_PLAN U12.6, SPEC §6.6 v0.42): a sparkline of up to 24
 * months (decoration: the list carries the figures), then the months newest first, each with the
 * price, its date and where it came from. Months imported from the sheet have none; with no
 * stored price the section isn't shown.
 */
export function MonthEndPrices({
  prices,
  currency,
}: {
  /** Oldest first, as `GET /api/instruments/:id` returns them. */
  prices: readonly MonthEndPriceView[];
  currency: string;
}) {
  const units = useUnits();
  if (prices.length === 0) return null;
  const points = sparklinePoints(
    prices.map((p) => p.price),
    W,
    H,
  );
  const newest = [...prices].reverse();
  const values = prices.map((p) => p.price);
  const row = (p: MonthEndPriceView) => (
    <Row
      key={p.month}
      title={monthLabel(p.month)}
      detail={[p.priceDate ? dayMonth(p.priceDate) : null, MONTH_PRICE_SOURCE_LABEL[p.source]]
        .filter(Boolean)
        .join(' · ')}
      value={<span className="tabular-nums">{units.price(p.price, currency)}</span>}
    />
  );

  return (
    <section className="flex flex-col gap-1.5" data-testid="month-end-prices">
      <GroupHeading title="Month-end prices" />
      {points ? (
        <Card className="px-4 pt-3 pb-2">
          <svg
            aria-hidden
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className="h-14 w-full overflow-visible text-wealth-stocks"
          >
            <polyline
              points={points}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <p className="mt-1 flex justify-between gap-2 text-footnote text-muted-foreground tabular-nums">
            <span>{shortMonthLabel(prices[0]!.month)}</span>
            <span>{shortMonthLabel(prices.at(-1)!.month)}</span>
          </p>
          <p className="text-footnote text-muted-foreground tabular-nums">
            Low {units.price(Math.min(...values), currency)} · High{' '}
            {units.price(Math.max(...values), currency)}
          </p>
        </Card>
      ) : null}
      <ul
        role="list"
        className="overflow-hidden rounded-2xl bg-card text-card-foreground pointer-fine:rounded-xl pointer-fine:border"
      >
        {newest.slice(0, SHOWN).map(row)}
      </ul>
      {newest.length > SHOWN ? (
        <Disclosure
          title="Earlier months"
          summary={`${newest.length - SHOWN} more, from ${shortMonthLabel(prices[0]!.month)}`}
          className="pointer-fine:rounded-xl pointer-fine:border"
        >
          <ul role="list" className="-mx-4 -mb-4">
            {newest.slice(SHOWN).map(row)}
          </ul>
        </Disclosure>
      ) : null}
    </section>
  );
}
