import { describe, expect, it } from 'vitest';
import {
  addMonths,
  currentMonth,
  financialYear,
  isValidDate,
  isoUtcOffset,
  lastDayOfMonth,
  monthLabel,
  monthOf,
  todayLocal,
  yearToDate,
} from './dates';

describe('dates', () => {
  it('validates real calendar dates', () => {
    expect(isValidDate('2026-12-17')).toBe(true);
    expect(isValidDate('2024-02-29')).toBe(true);
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2026-13-01')).toBe(false);
    expect(isValidDate('2026-1-01')).toBe(false);
    expect(isValidDate('17/12/2026')).toBe(false);
  });

  it('uses the local calendar date', () => {
    const d = new Date(2026, 11, 17, 23, 59);
    expect(todayLocal(d)).toBe('2026-12-17');
    expect(currentMonth(d)).toBe('2026-12');
  });

  it('works with months', () => {
    expect(monthOf('2026-12-17')).toBe('2026-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-03', -14)).toBe('2025-01');
    expect(lastDayOfMonth('2026-11')).toBe('2026-11-30');
    expect(lastDayOfMonth('2024-02')).toBe('2024-02-29');
    expect(lastDayOfMonth('2026-12')).toBe('2026-12-31');
    expect(monthLabel('2026-11')).toBe('November 2026');
  });

  it('reads the UTC offset an ISO time carries (v0.28)', () => {
    expect(isoUtcOffset('2026-12-21T11:35:12+04:00')).toBe(240);
    expect(isoUtcOffset('2026-12-21T11:35:12.250+05:30')).toBe(330);
    expect(isoUtcOffset('2026-12-21T11:35:12-03:30')).toBe(-210);
    expect(isoUtcOffset('2026-12-21T11:35:12+00:00')).toBe(0);
    expect(isoUtcOffset('2026-12-21T11:35:12+14:00')).toBe(840);
    expect(isoUtcOffset('2026-12-21T11:35:12-12:00')).toBe(-720);
    // No offset: Z says nothing about the device, -00:00 means unknown, the rest is out of range.
    expect(isoUtcOffset('2026-12-21T07:35:12.000Z')).toBeNull();
    expect(isoUtcOffset('2026-12-21T07:35:12-00:00')).toBeNull();
    expect(isoUtcOffset('2026-12-21T11:35:12+23:00')).toBeNull();
    expect(isoUtcOffset('2026-12-21T11:35:12-13:00')).toBeNull();
  });

  it('finds the financial year (April–March) and the calendar year to date (D15)', () => {
    expect(financialYear('2026-12-22')).toEqual({
      from: '2026-04-01',
      to: '2027-03-31',
      label: 'FY 2026–27',
    });
    expect(financialYear('2027-03-31')).toEqual(financialYear('2026-04-01'));
    expect(financialYear('2026-03-31')).toEqual({
      from: '2025-04-01',
      to: '2026-03-31',
      label: 'FY 2025–26',
    });
    expect(financialYear('2026-01-01').label).toBe('FY 2025–26');
    expect(financialYear('2099-06-30').label).toBe('FY 2099–00');
    expect(yearToDate('2026-12-22')).toEqual({
      from: '2026-01-01',
      to: '2026-12-22',
      label: '2026',
    });
    expect(yearToDate('2027-01-01')).toEqual({
      from: '2027-01-01',
      to: '2027-01-01',
      label: '2027',
    });
  });
});
