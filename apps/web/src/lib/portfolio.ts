import { percent } from './report-view';

export const TYPE_LABEL = { equity: 'Stocks', mf: 'Mutual funds' } as const;

/** "+12.3 %" / "-4.0 %": the sign carries the direction, so it never relies on colour alone. */
export function signedPercent(bp: number | null): string {
  if (bp === null) return '–';
  return `${bp > 0 ? '+' : ''}${percent(bp)}`;
}

/** Gains in the income colour, losses in the destructive colour, zero plain. */
export const pnlClass = (minor: number | null) =>
  minor === null || minor === 0 ? '' : minor > 0 ? 'text-income-strong' : 'text-destructive';
