import type { CloseProgress } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  budgetsLine,
  changeArrow,
  matchedLine,
  monthName,
  monthShortName,
  progressLine,
  ratioText,
  shareText,
} from './month-review';

// Synthetic figures only (R10).
describe('month review wording', () => {
  it('names months short and long', () => {
    expect(monthShortName('2026-10')).toBe('Oct');
    expect(monthName('2026-11')).toBe('November');
  });

  it('ratios and shares with one decimal', () => {
    expect(ratioText(21_000)).toBe('2.1×');
    expect(ratioText(20_000)).toBe('2×');
    expect(ratioText(15_000)).toBe('1.5×');
    expect(shareText(30)).toBe('0.3 %');
    expect(shareText(1_250)).toBe('12.5 %');
    expect(shareText(0)).toBe('0 %');
    expect(shareText(4)).toBe('<0.1 %');
  });

  it('budgets, tracking and the change arrow', () => {
    expect(budgetsLine({ withLimit: 9, within: 7, over: [] })).toBe('7 of 9 within their limit');
    expect(budgetsLine({ withLimit: 1, within: 1, over: [] })).toBe('1 of 1 within its limit');
    expect(
      matchedLine({ unaccounted: 0, shareBp: null, accounts: 9, matchedWithoutAdjustment: 8 }),
    ).toBe('8 of 9 accounts matched without an adjustment');
    expect(
      matchedLine({ unaccounted: 0, shareBp: null, accounts: 1, matchedWithoutAdjustment: 1 }),
    ).toBe('1 of 1 account matched without an adjustment');
    expect(changeArrow(5)).toEqual({ arrow: '▲', word: 'up' });
    expect(changeArrow(-5)).toEqual({ arrow: '▼', word: 'down' });
    expect(changeArrow(0)).toBeNull();
  });

  it('an open month’s progress in one line', () => {
    const p: CloseProgress = {
      balances: { done: 3, total: 9, rows: [] },
      rates: { done: 0, total: 0, missing: [] },
      prices: { done: 2, total: 4, missing: ['A', 'B'] },
      gaps: { open: 1, accountIds: ['a'] },
      unconverted: 0,
      remaining: 9,
      canLock: false,
    };
    expect(progressLine(p)).toBe('Balances 3 of 9 · Prices 2 of 4 · Gaps 1');
    expect(
      progressLine({
        ...p,
        prices: { done: 0, total: 0, missing: [] },
        gaps: { open: 0, accountIds: [] },
      }),
    ).toBe('Balances 3 of 9 · Gaps ✓');
  });
});
