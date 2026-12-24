import { DeleteIcon, DivideIcon, MinusIcon, PlusIcon, XIcon } from 'lucide-react';
import { useRef } from 'react';
import { useGrouping } from '@/lib/format';
import { applyKey, spokenAmount, type AmountKey } from '@/lib/amount-keys';
import { cn } from '@/lib/utils';

const LONG_PRESS_MS = 500;

interface KeyDef {
  key: AmountKey;
  label: string;
  content: React.ReactNode;
  kind: 'digit' | 'operator' | 'delete';
}

const digit = (d: Extract<AmountKey, `${number}`>): KeyDef => ({
  key: d,
  label: d,
  content: d,
  kind: 'digit',
});

// 1 2 3 ⌫ / 4 5 6 + / 7 8 9 − / . 0 × ÷ (UX_PLAN U7 wireframe).
const KEYS: KeyDef[] = [
  digit('1'),
  digit('2'),
  digit('3'),
  { key: 'backspace', label: 'Delete', content: <DeleteIcon aria-hidden />, kind: 'delete' },
  digit('4'),
  digit('5'),
  digit('6'),
  { key: '+', label: 'Plus', content: <PlusIcon aria-hidden />, kind: 'operator' },
  digit('7'),
  digit('8'),
  digit('9'),
  { key: '−', label: 'Minus', content: <MinusIcon aria-hidden />, kind: 'operator' },
  { key: '.', label: 'Decimal point', content: '.', kind: 'digit' },
  digit('0'),
  { key: '×', label: 'Times', content: <XIcon aria-hidden />, kind: 'operator' },
  { key: '÷', label: 'Divided by', content: <DivideIcon aria-hidden />, kind: 'operator' },
];

/**
 * The amount keypad on touch screens (UX_PLAN U7.2, D8): digits, a decimal point, delete (hold
 * to clear) and + − × ÷, as real 56 px buttons. The amount, or the sum's result, is announced
 * through a polite live region. The keys don't take focus from the amount field.
 */
export function AmountPad({
  value,
  onValueChange,
  currency,
  start = '',
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  currency: string;
  /** What an empty field shows as its value: + − × ÷ go on from it, a digit replaces it. */
  start?: string;
  className?: string;
}) {
  const grouping = useGrouping();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cleared = useRef(false);

  const stopTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  return (
    <div className={cn('grid grid-cols-4 gap-2', className)} role="group" aria-label="Keypad">
      {KEYS.map((k) => (
        <button
          key={k.key}
          type="button"
          aria-label={k.label}
          // Keep the focus (and the caret) in the amount field.
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse') e.preventDefault();
            if (k.key !== 'backspace') return;
            cleared.current = false;
            stopTimer();
            timer.current = setTimeout(() => {
              cleared.current = true;
              onValueChange('');
            }, LONG_PRESS_MS);
          }}
          onPointerUp={stopTimer}
          onPointerLeave={stopTimer}
          onPointerCancel={stopTimer}
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => {
            // A long press on delete already cleared the amount.
            if (k.key === 'backspace' && cleared.current) {
              cleared.current = false;
              return;
            }
            onValueChange(applyKey(value || (k.kind === 'operator' ? start : ''), k.key, currency));
          }}
          className={cn(
            'flex h-14 cursor-pointer items-center justify-center rounded-xl text-title font-medium tabular-nums outline-none transition-colors duration-fast select-none [-webkit-touch-callout:none] focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-6',
            k.kind === 'digit'
              ? 'bg-card text-foreground active:bg-accent'
              : 'bg-muted text-foreground active:bg-accent',
          )}
        >
          {k.content}
        </button>
      ))}
      <div aria-live="polite" className="sr-only">
        {spokenAmount(value || start, currency, grouping)}
      </div>
    </div>
  );
}
