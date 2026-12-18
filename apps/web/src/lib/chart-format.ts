/** Shared chart formatting for the Reports screen (kept out of component files). */

/** Axis ticks: compact major units, e.g. 1.2M, 450K. */
export function compactTick(minor: number, digits: number): string {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(
    minor / 10 ** digits,
  );
}

/** Recessive chart chrome shared by every chart. */
export const axisProps = {
  stroke: 'var(--chart-axis)',
  tick: { fill: 'var(--muted-foreground)', fontSize: 11 },
  tickLine: false,
} as const;
