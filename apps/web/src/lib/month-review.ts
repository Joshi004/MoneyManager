/**
 * The words of a month's page (UX_PLAN U14.3, SPEC §6.4 v0.45): the review of a locked month and
 * the open month's progress line. Pure, so the wording is tested once.
 */
import type { CloseProgress, ReviewBudgets, ReviewTracking } from '@mm/core';
import { progressItems } from './month-close';

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** "Oct" for 2026-10: what a figure is compared with ("vs Oct"). */
export function monthShortName(month: string): string {
  return MONTH_SHORT[Number(month.slice(5, 7)) - 1] ?? month;
}

/** "November" for 2026-11. */
export function monthName(month: string): string {
  return new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(
    'en-GB',
    { month: 'long' },
  );
}

/** A ratio in basis points as "2.1×" (one decimal, a trailing ".0" dropped). */
export function ratioText(ratioBp: number): string {
  return `${(ratioBp / 10_000).toFixed(1).replace(/\.0$/, '')}×`;
}

/** A share in basis points with one decimal: 30 → "0.3 %"; under 0.1 % → "<0.1 %". */
export function shareText(bp: number): string {
  if (bp > 0 && bp < 10) return '<0.1 %';
  return `${(bp / 100).toFixed(1).replace(/\.0$/, '')} %`;
}

/** "7 of 9 within their limit" (one category: "within its limit"). */
export function budgetsLine(b: ReviewBudgets): string {
  return `${b.within} of ${b.withLimit} within ${b.withLimit === 1 ? 'its' : 'their'} limit`;
}

/** "8 of 9 accounts matched without an adjustment". */
export function matchedLine(t: ReviewTracking): string {
  return `${t.matchedWithoutAdjustment} of ${t.accounts} ${t.accounts === 1 ? 'account' : 'accounts'} matched without an adjustment`;
}

/** ▲ / ▼ and the word for screen readers; null for no change. */
export function changeArrow(change: number): { arrow: '▲' | '▼'; word: 'up' | 'down' } | null {
  if (change === 0) return null;
  return change > 0 ? { arrow: '▲', word: 'up' } : { arrow: '▼', word: 'down' };
}

/**
 * An open month's progress in one line: "Balances 3 of 9 · Prices 2 of 4 · Gaps 1", or
 * "Gaps ✓" when nothing is left to explain.
 */
export function progressLine(p: CloseProgress): string {
  return progressItems(p)
    .map((i) =>
      i.section === 'gaps'
        ? `Gaps ${i.done ? '✓' : i.count}`
        : `${i.label} ${i.count.replace('/', ' of ')}`,
    )
    .join(' · ');
}
