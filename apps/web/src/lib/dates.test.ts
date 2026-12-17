import { describe, expect, it } from 'vitest';
import { dayLabel, monthLabel } from './dates';

describe('date labels', () => {
  it('labels months and days', () => {
    expect(monthLabel('2026-12')).toBe('December 2026');
    expect(dayLabel('2026-12-17', '2026-12-17')).toBe('Today');
    expect(dayLabel('2026-12-16', '2026-12-17')).toBe('Yesterday');
    expect(dayLabel('2026-12-01', '2026-12-17')).toBe('Tue 1 Dec');
    expect(dayLabel('2025-12-01', '2026-12-17')).toBe('Mon, 1 Dec 2025');
    expect(dayLabel('2027-01-01', '2027-01-01')).toBe('Today');
    expect(dayLabel('2026-12-31', '2027-01-01')).toBe('Yesterday');
  });
});
