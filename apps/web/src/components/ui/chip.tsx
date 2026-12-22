import { XIcon } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

// 36 px chips whose tap area reaches 44 px with touch (R21) through an invisible extension.
const CHIP =
  "relative inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-subhead whitespace-nowrap outline-none transition-colors duration-fast select-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1 pointer-coarse:after:inset-x-0 pointer-coarse:after:content-[''] pointer-fine:h-7 pointer-fine:px-2.5 [&_svg]:size-4 [&_svg]:shrink-0";

const CHIP_OFF = 'bg-card text-foreground hover:bg-accent active:bg-accent';
const CHIP_ON = 'border-primary bg-primary text-primary-foreground';

/** A choice chip: pressed or not (`aria-pressed`). */
export function Chip({
  selected = false,
  className,
  ...props
}: React.ComponentProps<'button'> & { selected?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(CHIP, selected ? CHIP_ON : CHIP_OFF, className)}
      {...props}
    />
  );
}

/**
 * A filter: "Account" until set, then "Account: HDFC" with a ✕ that clears it. The chip opens
 * the filter's picker; the ✕ is its own button.
 */
export function FilterChip({
  label,
  value,
  onClick,
  onClear,
  className,
}: {
  label: string;
  value?: React.ReactNode;
  onClick: () => void;
  onClear: () => void;
  className?: string;
}) {
  const set = value !== undefined && value !== null && value !== '';
  if (!set) {
    return (
      <button type="button" onClick={onClick} className={cn(CHIP, CHIP_OFF, className)}>
        {label}
      </button>
    );
  }
  return (
    <span className={cn('inline-flex shrink-0 items-center rounded-full', CHIP_ON, className)}>
      <button
        type="button"
        onClick={onClick}
        className={cn(CHIP, 'border-0 bg-transparent pr-1 text-inherit pointer-fine:pr-1')}
      >
        {label}: <span className="font-medium">{value}</span>
      </button>
      <button
        type="button"
        onClick={onClear}
        aria-label={`Clear ${label}`}
        className={cn(
          CHIP,
          'border-0 bg-transparent px-2 text-inherit hover:bg-black/10 pointer-fine:px-1.5',
        )}
      >
        <XIcon aria-hidden />
      </button>
    </span>
  );
}

/** A row of chips that scrolls sideways, edge to edge on the phone. */
export function ChipScroller({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      role="group"
      className={cn(
        '-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:snap-start',
        className,
      )}
      {...props}
    />
  );
}

/**
 * One choice of a few as chips that wrap (a `role="radiogroup"`): Tab reaches the chosen chip,
 * the arrow keys (and Home, End) move the choice, as native radios do.
 */
export function RadioChips<T extends string>({
  value,
  onChange,
  options,
  className,
  'aria-label': ariaLabel,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: React.ReactNode }[];
  className?: string;
  'aria-label': string;
}) {
  function move(e: React.KeyboardEvent<HTMLButtonElement>, index: number) {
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
    const group = e.currentTarget.parentElement;
    (group?.children[next] as HTMLElement | undefined)?.focus();
  }

  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('flex flex-wrap gap-2', className)}>
      {options.map((o, i) => {
        const checked = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => move(e, i)}
            className={cn(CHIP, checked ? CHIP_ON : CHIP_OFF)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
