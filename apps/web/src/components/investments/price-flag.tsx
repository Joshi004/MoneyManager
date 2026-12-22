import { clsx } from 'clsx';
import { dayMonth } from '@/lib/net-worth';
import { pnlTone, type PriceFlag } from '@/lib/portfolio';
import { useMoney } from '@/lib/format';

/**
 * A row's word about its price (SPEC §6.6 *Prices*, v0.42): "⚠ 18 Dec" for a stale price (read as
 * "stale price, 18 Dec"), "30 Nov month-end price" or "At cost" for an estimate.
 */
export function PriceFlagText({ flag, short = false }: { flag: PriceFlag; short?: boolean }) {
  if (flag.kind === 'stale')
    return (
      <span className="whitespace-nowrap text-warning" data-testid="price-flag" data-kind="stale">
        <span aria-hidden>⚠ </span>
        <span className="sr-only">stale price, </span>
        {dayMonth(flag.date)}
      </span>
    );
  if (flag.kind === 'month_end')
    return (
      <span
        className="whitespace-nowrap text-warning"
        data-testid="price-flag"
        data-kind="month_end"
      >
        {flag.date ? `${dayMonth(flag.date)} ` : ''}
        {short ? 'month-end' : 'month-end price'}
      </span>
    );
  return (
    <span className="whitespace-nowrap text-warning" data-testid="price-flag" data-kind="cost">
      {short ? 'at cost' : 'At cost'}
    </span>
  );
}

/**
 * A gain or loss with its glyph and sign ("▲ +₹440", "▼ -₹2,400"), coloured; the glyph is
 * decoration, the sign carries the direction. `percent` adds "(+37.6 %)".
 */
export function PnlText({
  minor,
  currency,
  whole = false,
  percent,
  suffix,
  className,
}: {
  minor: number | null;
  currency: string;
  whole?: boolean;
  /** Already formatted, e.g. `signedPercent(growthBp)`. */
  percent?: string;
  suffix?: string;
  className?: string;
}) {
  const money = useMoney();
  if (minor === null) return <span className={clsx('text-muted-foreground', className)}>–</span>;
  const tone = pnlTone(minor);
  return (
    <span className={clsx('whitespace-nowrap tabular-nums', tone.className, className)}>
      {tone.glyph ? <span aria-hidden>{tone.glyph} </span> : null}
      {money(minor, currency, { signed: true, whole })}
      {percent ? ` (${percent})` : null}
      {suffix ? <span className="text-muted-foreground"> {suffix}</span> : null}
    </span>
  );
}
