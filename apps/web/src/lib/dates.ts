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
