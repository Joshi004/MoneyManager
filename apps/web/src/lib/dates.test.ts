import { describe, expect, it } from 'vitest';
import { dayLabel, formatDateTime, monthLabel, monthName } from './dates';

describe('date labels', () => {
  it('labels months and days', () => {
    expect(monthLabel('2026-12')).toBe('December 2026');
    expect(monthName('2026-11')).toBe('November');
    expect(dayLabel('2026-12-17', '2026-12-17')).toBe('Today');
    expect(dayLabel('2026-12-16', '2026-12-17')).toBe('Yesterday');
    expect(dayLabel('2026-12-01', '2026-12-17')).toBe('Tue 1 Dec');
    expect(dayLabel('2025-12-01', '2026-12-17')).toBe('Mon, 1 Dec 2025');
    expect(dayLabel('2027-01-01', '2027-01-01')).toBe('Today');
    expect(dayLabel('2026-12-31', '2027-01-01')).toBe('Yesterday');
  });
});

describe('formatDateTime', () => {
  // Built on this device's clock, so the test holds in any time zone.
  const at = (y: number, m: number, d: number, h: number, min: number) =>
    new Date(y, m - 1, d, h, min).toISOString();

  it('reads like the day headings, with the time', () => {
    expect(formatDateTime(at(2026, 12, 17, 13, 5), '2026-12-17')).toBe('Today, 13:05');
    expect(formatDateTime(at(2026, 12, 16, 0, 0), '2026-12-17')).toBe('Yesterday, 00:00');
    expect(formatDateTime(at(2026, 12, 1, 9, 30), '2026-12-17')).toBe('Tue 1 Dec, 09:30');
    expect(formatDateTime(at(2025, 12, 1, 23, 59), '2026-12-17')).toBe('Mon, 1 Dec 2025, 23:59');
  });
});
