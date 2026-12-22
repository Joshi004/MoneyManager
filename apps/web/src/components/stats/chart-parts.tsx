import { ChevronRightIcon } from 'lucide-react';
import type * as React from 'react';
import { usePlotArea, useXAxisScale } from 'recharts';
import { cn } from '@/lib/utils';

/**
 * Imported months shaded behind a month chart (UX_PLAN U13 decision 15): one band per run of
 * imported bars, from the first bar's start to the last one's end. Rendered inside the chart.
 */
export function ImportedShade({ runs }: { runs: readonly { from: string; to: string }[] }) {
  const x = useXAxisScale();
  const area = usePlotArea();
  if (!x || !area || runs.length === 0) return null;
  return (
    <g aria-hidden className="pointer-events-none">
      {runs.map((r) => {
        const start = x(r.from, { position: 'start' });
        const end = x(r.to, { position: 'end' });
        if (start === undefined || end === undefined) return null;
        return (
          <rect
            key={r.from}
            data-testid="imported-shade"
            x={start}
            y={area.y}
            width={Math.max(end - start, 1)}
            height={area.height}
            fill="var(--muted)"
            opacity={0.6}
          />
        );
      })}
    </g>
  );
}

/**
 * The fixed readout under a chart (UX_PLAN U13.4), in place of a floating tooltip: the selected
 * bar, else the hovered one, else the latest. A button whose visible text is its name; it opens
 * that month.
 */
export function ChartReadout({
  children,
  onClick,
  selected = false,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  /** The bar shown is the one selected (its sheet or pane is open). */
  selected?: boolean;
}) {
  return (
    <button
      type="button"
      data-testid="chart-readout"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        'flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl bg-secondary/60 px-3 py-2 text-left text-subhead tabular-nums outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default',
        selected && 'ring-1 ring-primary/40',
      )}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {onClick ? (
        <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      ) : null}
    </button>
  );
}

/** A table's month cell: a button that opens the month (its text is the row's name). */
export function MonthButton({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-1 cursor-pointer rounded px-1 text-left text-primary outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {text}
    </button>
  );
}
