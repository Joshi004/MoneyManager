/**
 * Dates (R14): a transaction's `date` is a local calendar date `YYYY-MM-DD`;
 * a month is `YYYY-MM`. Timestamps are UTC ISO strings.
 */

export const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** True for a real calendar date in `YYYY-MM-DD` form (rejects 2026-02-30). */
export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Today's local calendar date as `YYYY-MM-DD`. */
export function todayLocal(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The current local month as `YYYY-MM`. */
export function currentMonth(now: Date = new Date()): string {
  return todayLocal(now).slice(0, 7);
}

/** `2026-12-17` → `2026-12`. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** Add (or subtract) whole months: addMonths('2026-12', 1) → '2027-01'. */
export function addMonths(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/** The last calendar day of a month: lastDayOfMonth('2026-02') → '2026-02-28'. */
export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${month}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
}

/** A month in words for messages: '2026-11' → 'November 2026'. */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const name = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', {
    month: 'long',
    timeZone: 'UTC',
  });
  return `${name} ${y}`;
}

/** UTC ISO timestamp, e.g. for created_at / updated_at. */
export function nowIso(now: Date = new Date()): string {
  return now.toISOString();
}

/**
 * The UTC offset an ISO 8601 time carries, in minutes east of UTC (SPEC §6.7, v0.28):
 * `…+05:30` → 330, `…-03:30` → -210, `…+00:00` → 0. `null` when it carries none: a trailing `Z`
 * (the time is in UTC, which says nothing about where the device was), `-00:00` (RFC 3339's
 * "offset unknown"), or an offset outside -12:00…+14:00.
 */
export function isoUtcOffset(iso: string): number | null {
  const m = /([+-])(\d{2}):(\d{2})$/.exec(iso);
  if (!m) return null;
  const [, sign, hh = '', mm = ''] = m;
  if (sign === '-' && hh === '00' && mm === '00') return null;
  const minutes = (sign === '-' ? -1 : 1) * (Number(hh) * 60 + Number(mm));
  return minutes >= -720 && minutes <= 840 ? minutes : null;
}

/** A range of calendar dates, both ends included, with how it reads ("FY 2026–27", "2026"). */
export interface Period {
  from: string;
  to: string;
  label: string;
}

/**
 * The Indian financial year (April–March) that `date` falls in (SPEC v0.30 D15):
 * financialYear('2026-12-22') → { from: '2026-04-01', to: '2027-03-31', label: 'FY 2026–27' };
 * 31 March still belongs to the year that started the April before.
 */
export function financialYear(date: string): Period {
  const year = Number(date.slice(0, 4));
  const start = Number(date.slice(5, 7)) >= 4 ? year : year - 1;
  return {
    from: `${start}-04-01`,
    to: `${start + 1}-03-31`,
    label: `FY ${start}–${String((start + 1) % 100).padStart(2, '0')}`,
  };
}

/** The calendar year to date (D15): yearToDate('2026-12-22') → { from: '2026-01-01', to: '2026-12-22', label: '2026' }. */
export function yearToDate(date: string): Period {
  const year = date.slice(0, 4);
  return { from: `${year}-01-01`, to: date, label: year };
}
