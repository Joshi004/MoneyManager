import { todayLocal } from '@mm/core';

function parse(date: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

/** "December 2026". */
export function monthLabel(month: string): string {
  return parse(`${month}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

/** "Today", "Yesterday" or "Wed 17 Dec" (with the year when it isn't this year). */
export function dayLabel(date: string, today: string = todayLocal()): string {
  if (date === today) return 'Today';
  const y = parse(today);
  y.setDate(y.getDate() - 1);
  if (date === todayLocal(y)) return 'Yesterday';
  const d = parse(date);
  return d.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(date.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
  });
}

/** "1 Dec 2026". */
export function shortDate(date: string): string {
  return parse(date).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * The time of an event where it happened (v0.27): "13:05" at its UTC offset, with the offset
 * when it differs from this device's ("13:05 UTC+4").
 */
export function eventTime(occurredAt: string, utcOffset: number | null): string {
  const ms = Date.parse(occurredAt);
  const here = -new Date(ms).getTimezoneOffset();
  const offset = utcOffset ?? here;
  const local = new Date(ms + offset * 60_000);
  const hhmm = `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`;
  if (offset === here) return hhmm;
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  const mins = abs % 60;
  return `${hhmm} UTC${sign}${Math.floor(abs / 60)}${mins ? `:${String(mins).padStart(2, '0')}` : ''}`;
}
