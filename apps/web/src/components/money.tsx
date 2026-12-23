import { useCompactMoney, useMoney } from '@/lib/format';
import { isLongMoney } from '@/lib/money-display';
import { cn } from '@/lib/utils';

export type MoneyKind = 'income' | 'expense' | 'transfer';

/**
 * An amount with its currency (UX_PLAN U3.3): income green, expenses in the text colour,
 * transfers muted (R22); exact, whole units or compact (U1); never wraps, and a long amount
 * steps down one size. A compact amount carries the exact one as its title.
 */
export function Money({
  minor,
  currency,
  kind,
  format = 'exact',
  signed = false,
  className,
}: {
  minor: number;
  currency: string;
  kind?: MoneyKind;
  format?: 'exact' | 'whole' | 'compact';
  /** A "+" on positive amounts. */
  signed?: boolean;
  className?: string;
}) {
  const money = useMoney();
  const compact = useCompactMoney();
  const exact = money(minor, currency, { signed, whole: format === 'whole' });
  const text = format === 'compact' ? compact(minor, currency) : exact;
  return (
    <span
      title={format === 'compact' ? money(minor, currency) : undefined}
      className={cn(
        'whitespace-nowrap tabular-nums',
        kind === 'income' && 'text-income-strong',
        kind === 'transfer' && 'text-transfer',
        className,
      )}
    >
      {/* One step down from whatever size the caller set (an inner em, so it never fights it). */}
      {isLongMoney(text) ? <span className="text-[0.875em]">{text}</span> : text}
    </span>
  );
}
