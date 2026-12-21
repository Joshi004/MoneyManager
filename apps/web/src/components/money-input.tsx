import { ChevronDownIcon } from 'lucide-react';
import type * as React from 'react';
import { fieldClass } from '@/components/ui/input';
import { useGrouping } from '@/lib/format';
import { groupAmountInput, ungroupAmountInput } from '@/lib/money-input';
import { cn } from '@/lib/utils';

/**
 * An amount field (UX_PLAN U3.3): the decimal keypad, digit grouping when it loses focus and
 * plain digits while editing; the currency as a chip in front (a button when it can change).
 * The value stays the text typed, which the form parses with `parseAmount` (R13).
 */
export function MoneyInput({
  value,
  onValueChange,
  currency,
  onCurrencyClick,
  allowNegative = false,
  className,
  onFocus,
  onBlur,
  ...props
}: Omit<React.ComponentProps<'input'>, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (value: string) => void;
  currency: string;
  /** Makes the currency chip a button (e.g. to open the CurrencySheet). */
  onCurrencyClick?: () => void;
  allowNegative?: boolean;
}) {
  const grouping = useGrouping();
  const chip = 'flex shrink-0 items-center gap-1 text-sm font-medium text-muted-foreground';
  return (
    <div
      className={cn(
        fieldClass,
        'items-center gap-2 px-0 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-aria-invalid:border-destructive',
        className,
      )}
    >
      {onCurrencyClick ? (
        <button
          type="button"
          onClick={onCurrencyClick}
          aria-label={`Currency: ${currency}`}
          className={cn(
            chip,
            'h-full cursor-pointer rounded-l-xl border-r pr-2 pl-3 outline-none hover:text-foreground focus-visible:bg-accent',
          )}
        >
          {currency}
          <ChevronDownIcon aria-hidden className="size-3.5" />
        </button>
      ) : (
        <span className={cn(chip, 'pl-3')}>{currency}</span>
      )}
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onFocus={(e) => {
          onValueChange(ungroupAmountInput(value));
          onFocus?.(e);
        }}
        onBlur={(e) => {
          onValueChange(groupAmountInput(value, currency, grouping, allowNegative));
          onBlur?.(e);
        }}
        className="h-full min-w-0 flex-1 bg-transparent pr-3 text-right tabular-nums outline-none placeholder:text-muted-foreground"
        {...props}
      />
    </div>
  );
}
