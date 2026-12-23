import * as React from 'react';
import { cn } from '@/lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
}

/**
 * 2–6 mutually exclusive options in one bar (UX_PLAN U3.3). A radio group: Tab reaches the
 * chosen option, the arrow keys (and Home, End) move the choice, as native radios do. A value
 * that isn't one of the options (Stats' Custom period, U13) checks none; Tab then reaches the
 * first.
 */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className,
  'aria-label': ariaLabel,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  className?: string;
  'aria-label': string;
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = options.findIndex((o) => o.value === value);
  const current = Math.max(0, chosen);

  function move(e: React.KeyboardEvent, index: number) {
    const last = options.length - 1;
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? index === last
          ? 0
          : index + 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? index === 0
            ? last
            : index - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    onChange(options[next]!.value);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn('inline-grid auto-cols-fr grid-flow-col rounded-xl bg-muted p-0.5', className)}
    >
      {options.map((o, i) => {
        const checked = i === chosen;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={i === current ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => move(e, i)}
            className={cn(
              // 40 px inside the 44 px track; the tap area takes the track's edge too.
              'relative h-10 cursor-pointer rounded-[0.625rem] px-3 text-subhead whitespace-nowrap outline-none transition-[background-color,color,box-shadow] duration-fast focus-visible:ring-[3px] focus-visible:ring-ring/50 tap-target pointer-fine:h-7',
              checked
                ? 'bg-card font-medium text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
