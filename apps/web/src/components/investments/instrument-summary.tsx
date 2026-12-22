import { clsx } from 'clsx';
import { indiaToday, priceFreshness, type InstrumentDetail } from '@mm/core';
import type * as React from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { useMoney, useUnits } from '@/lib/format';
import { dayMonth } from '@/lib/net-worth';
import { PRICE_SOURCE_LABEL, priceFlag, signedPercent } from '@/lib/portfolio';
import { PnlText, PriceFlagText } from './price-flag';

/**
 * A holding's hero (UX_PLAN U12.6, SPEC §6.6): its current value with the unrealised P&L and
 * the change since the reference month-end; the price with its date and source, or its flag
 * (⚠ stale, valued at a month-end price or at cost), and Edit price; then the figures: units,
 * average price, invested, realised P&L for the financial year, the calendar year and all time,
 * dividends and charges.
 */
export function InstrumentSummary({
  detail,
  onEditPrice,
  today = indiaToday(new Date()),
}: {
  detail: InstrumentDetail;
  onEditPrice: () => void;
  /** India's date, for the stale flag. */
  today?: string;
}) {
  const money = useMoney();
  const units = useUnits();
  const { instrument: i, holding: h, price, monthEnd, periods } = detail;
  const held = h.position.quantity > 0;
  const freshness = priceFreshness(
    [{ instrumentId: i.id, held, priceDate: price?.date ?? null }],
    today,
  );
  const flag = priceFlag(h, new Map(freshness.stale.map((s) => [s.instrumentId, s.date])));
  const estimated = h.priceBasis !== 'current';

  return (
    <Card className="p-4" data-testid="instrument-summary">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-footnote text-muted-foreground">Current value</p>
          <p className="text-[2rem] leading-tight font-bold tracking-tight whitespace-nowrap tabular-nums">
            {estimated ? (
              <span className="text-[0.75em] font-normal text-muted-foreground">≈ </span>
            ) : null}
            {money(h.valuation.currentValue ?? 0, i.currency)}
          </p>
          {held ? (
            <p className="text-subhead">
              <PnlText
                minor={h.valuation.unrealizedPnl}
                currency={i.currency}
                percent={signedPercent(h.valuation.growthBp)}
                suffix="unrealised"
              />
            </p>
          ) : null}
          {monthEnd && h.sinceMonthEnd !== null && (held || h.sinceMonthEnd !== 0) ? (
            <p className="text-subhead" data-testid="instrument-since">
              <PnlText
                minor={h.sinceMonthEnd}
                currency={i.currency}
                suffix={`since ${dayMonth(monthEnd.date, today)}`}
              />
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-col items-end text-right">
          <p className="text-footnote text-muted-foreground">Price</p>
          <p className="text-headline tabular-nums" data-testid="instrument-price">
            {price ? units.price(price.price, i.currency) : '–'}
          </p>
          <p className="text-footnote text-muted-foreground">
            {flag ? (
              <PriceFlagText flag={flag} />
            ) : price ? (
              `${dayMonth(price.date, today)} · ${PRICE_SOURCE_LABEL[price.source]}`
            ) : held ? null : (
              'Nothing held'
            )}
          </p>
          <Button variant="link" size="sm" className="h-9 px-0" onClick={onEditPrice}>
            Edit price
          </Button>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-3 text-subhead sm:grid-cols-4">
        <Stat label={i.type === 'equity' ? 'Shares' : 'Units'} testId="instrument-quantity">
          {units.quantity(h.position.quantity)}
          {h.position.pendingBuys > 0 ? (
            <span className="block text-footnote text-muted-foreground">
              + {h.position.pendingBuys} pending
            </span>
          ) : null}
        </Stat>
        <Stat label="Avg price" testId="instrument-average">
          {h.valuation.averagePrice === null
            ? '–'
            : units.price(h.valuation.averagePrice, i.currency)}
        </Stat>
        <Stat label="Invested">{money(h.valuation.invested, i.currency)}</Stat>
        <Stat label={periods ? `Realised ${periods.fy.label}` : 'Realised'}>
          <span data-testid="instrument-realised-fy">
            <PnlText
              minor={periods ? h.realizedFy : h.position.realizedPnl}
              currency={i.currency}
            />
          </span>
        </Stat>
        {periods ? (
          <Stat label={`Realised ${periods.ytd.label}`}>
            <PnlText minor={h.realizedYtd} currency={i.currency} />
          </Stat>
        ) : null}
        <Stat label="Realised, all time">
          <span data-testid="instrument-realised-all">
            <PnlText minor={h.position.realizedPnl} currency={i.currency} />
          </span>
        </Stat>
        <Stat label="Dividends">{money(detail.dividendsTotal, i.currency)}</Stat>
        <Stat label="Charges">{money(h.position.charges, i.currency)}</Stat>
      </dl>
    </Card>
  );
}

function Stat({
  label,
  className,
  testId,
  children,
}: {
  label: string;
  className?: string;
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-footnote text-muted-foreground">{label}</dt>
      <dd className={clsx('whitespace-nowrap tabular-nums', className)} data-testid={testId}>
        {children}
      </dd>
    </div>
  );
}
