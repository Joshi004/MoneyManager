/**
 * Where a budget bar's fill and its expected-by-today tick sit, as percentages of the limit
 * (display only; U5's `budgetLine` in core works out the figures and the status).
 */
export interface BarGeometry {
  /** Fill width, 0–100. */
  fill: number;
  /** The tick for "expected by today", 0–100, or null without one. */
  tick: number | null;
  /** Spent more than the limit. */
  over: boolean;
}

function percent(part: number, whole: number): number {
  return Math.min(100, Math.max(0, Math.round((part * 1000) / whole) / 10));
}

export function barGeometry(spent: number, limit: number, expected?: number | null): BarGeometry {
  if (limit <= 0) return { fill: spent > 0 ? 100 : 0, tick: null, over: spent > 0 };
  return {
    fill: percent(spent, limit),
    tick: expected === undefined || expected === null ? null : percent(expected, limit),
    over: spent > limit,
  };
}
