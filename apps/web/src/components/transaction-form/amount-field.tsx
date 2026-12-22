import { evaluateAmount, formatMoney } from '@mm/core';
import { ChevronDownIcon } from 'lucide-react';
import { useId } from 'react';
import type * as React from 'react';
import { useGrouping } from '@/lib/format';
import { groupTyped, sumResult, ungroupTyped } from '@/lib/amount-keys';
import { cn } from '@/lib/utils';

/**
 * The form's amount (UX_PLAN U7.2, D8): large, with the currency chip in front and the result
 * of a sum under it ("= 165").
 *
 * - `pad` (touch screens): the field never opens the iPhone's keyboard (`inputmode="none"`);
 *   the `AmountPad` types into it. It shows the digits grouped as they're typed.
 * - otherwise (the Mac): a text field that accepts sums ("120+45"); on leaving it, a sum is
 *   replaced by its result, and the amount is grouped.
 *
 * The value is the text typed, kept without grouping; the form evaluates it with
 * `evaluateAmount` (R13). It's a real text field labelled "Amount" either way.
 */
export function AmountField({
  id: idProp,
  label = 'Amount',
  value,
  onValueChange,
  currency,
  onCurrencyClick,
  pad,
  active = false,
  invalid = false,
  describedBy,
  autoFocus,
  onFocus,
  inputRef,
  className,
}: {
  id?: string;
  label?: string;
  value: string;
  onValueChange: (value: string) => void;
  currency: string;
  /** Makes the currency a button (it opens the CurrencySheet); without it the chip is text. */
  onCurrencyClick?: () => void;
  pad: boolean;
  /** The keypad is typing into it (touch screens): it's highlighted. */
  active?: boolean;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
  onFocus?: () => void;
  inputRef?: React.Ref<HTMLInputElement>;
  className?: string;
}) {
  // Unique per form: the Mac's Transactions pane can sit under the Add panel (UX_PLAN U9.5).
  const autoId = useId();
  const id = idProp ?? autoId;
  const grouping = useGrouping();
  const result = sumResult(value, currency, grouping);

  function finish() {
    if (pad || value.trim() === '') return;
    // A valid sum or amount becomes its result, grouped; anything else stays for the error.
    const r = evaluateAmount(value, currency, { allowZero: true });
    if (!r.ok) return;
    onValueChange(
      formatMoney(r.minor, currency, {
        grouping,
        symbol: false,
        alwaysShowDecimals: !r.isExpression && /\.\d/.test(value),
      }),
    );
  }

  const chipClass =
    'flex h-11 shrink-0 items-center gap-1 rounded-full bg-muted px-3 text-subhead font-medium text-foreground';

  return (
    <div className={cn('flex flex-col items-center gap-1', className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="flex w-full items-center gap-3">
        {onCurrencyClick ? (
          <button
            type="button"
            onClick={onCurrencyClick}
            aria-label={`Currency: ${currency}`}
            className={cn(
              chipClass,
              'cursor-pointer outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
            )}
          >
            {currency}
            <ChevronDownIcon aria-hidden className="size-4" />
          </button>
        ) : (
          <span className={cn(chipClass, 'text-muted-foreground')}>{currency}</span>
        )}
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode={pad ? 'none' : 'decimal'}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="0"
          // The keypad types at the end, so the field shows the digits grouped as they come.
          value={pad ? groupTyped(value, grouping) : value}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          autoFocus={autoFocus}
          onChange={(e) => onValueChange(pad ? ungroupTyped(e.target.value) : e.target.value)}
          onFocus={() => {
            if (!pad) onValueChange(ungroupTyped(value));
            onFocus?.();
          }}
          onBlur={finish}
          className={cn(
            'h-16 min-w-0 flex-1 rounded-xl bg-transparent px-2 text-right text-[2.5rem] leading-none font-semibold tracking-tight tabular-nums outline-none placeholder:text-muted-foreground/60 pointer-fine:h-14 pointer-fine:border pointer-fine:border-input pointer-fine:text-[2rem] pointer-fine:focus-visible:border-ring pointer-fine:focus-visible:ring-[3px] pointer-fine:focus-visible:ring-ring/50',
            pad && 'caret-transparent',
            active && 'bg-muted/60',
            invalid && 'text-destructive',
          )}
        />
      </div>
      <p
        className="min-h-5 self-end px-2 text-subhead text-muted-foreground tabular-nums"
        data-testid="sum-result"
      >
        {result !== null ? `= ${result}` : null}
      </p>
    </div>
  );
}
