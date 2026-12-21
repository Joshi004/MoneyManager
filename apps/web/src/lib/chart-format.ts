/** Shared chart formatting for the Reports screen (kept out of component files). */

/** Recessive chart chrome shared by every chart. Axis ticks use `useCompactMoney()`. */
export const axisProps = {
  stroke: 'var(--chart-axis)',
  tick: { fill: 'var(--muted-foreground)', fontSize: 11 },
  tickLine: false,
} as const;
