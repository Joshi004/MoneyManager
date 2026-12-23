/**
 * The self-check of a statement (SPEC §6.8) and the fingerprints of its rows. It can't be
 * overridden: what doesn't add up to the paisa isn't imported.
 */
import type { PrintedRow } from './cells';
import { StatementError, type StatementRow } from './types';

/** The figures the bank prints about the whole statement, where it prints them. */
export interface PrintedTotals {
  opening: number;
  closing: number;
  debits: number;
  credits: number;
  debitCount: number;
  creditCount: number;
}

export function rowMismatch(label: string, row: number): StatementError {
  return new StatementError(
    'self_check',
    `The ${label} statement doesn't add up at row ${row}, so nothing was imported.`,
    row,
  );
}

/** `total` as the owner finds it on the statement, e.g. "opening balance". */
export function totalMismatch(label: string, total: string): StatementError {
  return new StatementError(
    'self_check',
    `The ${label} statement doesn't add up: its ${total} doesn't match its rows. Nothing was imported.`,
  );
}

export function wrongDate(label: string, row: number, why: string): StatementError {
  return new StatementError(
    'self_check',
    `The date at row ${row} of the ${label} statement is ${why}, so nothing was imported.`,
    row,
  );
}

/** The index of the first row whose balance isn't the one before it plus its amount, or -1. */
const firstBreak = (rows: readonly PrintedRow[]) =>
  rows.findIndex((r, i) => i > 0 && rows[i - 1]!.balance + r.amount !== r.balance);

const ends = (rows: readonly PrintedRow[]) => ({
  opening: rows[0]!.balance - rows[0]!.amount,
  closing: rows.at(-1)!.balance,
});

const outOfOrder = (rows: readonly PrintedRow[]) =>
  rows.findIndex((r, i) => i > 0 && r.date < rows[i - 1]!.date);

/**
 * Checks a bank statement and returns its rows oldest first, without the ones of zero, and the
 * exact opening and closing balances. Which way round the bank lists them is read from the
 * running balances; when both ways fit, the printed balances and the dates decide. Dates must be
 * inside the period and in order: a day and month swapped by a spreadsheet shows up here.
 */
export function checkBank(
  label: string,
  printed: readonly PrintedRow[],
  period: { from: string; to: string },
  totals: PrintedTotals | null,
): { rows: PrintedRow[]; opening: number; closing: number } {
  if (period.from > period.to) throw totalMismatch(label, 'period');
  if (printed.length === 0) {
    if (!totals) {
      throw new StatementError('unreadable', `The ${label} statement has no transactions.`);
    }
    if (totals.debits || totals.credits || totals.debitCount || totals.creditCount) {
      throw totalMismatch(label, 'number of transactions');
    }
    if (totals.opening !== totals.closing) throw totalMismatch(label, 'closing balance');
    return { rows: [], opening: totals.opening, closing: totals.closing };
  }

  const listed = [...printed];
  const reversed = [...printed].reverse();
  const orders = [listed, reversed].filter((rows) => firstBreak(rows) < 0);
  if (orders.length === 0) {
    const newestFirst = printed[0]!.date > printed.at(-1)!.date;
    const rows = newestFirst ? reversed : listed;
    throw rowMismatch(label, rows[firstBreak(rows)]!.at);
  }
  const fitsTotals = (rows: readonly PrintedRow[]) =>
    !totals || (ends(rows).opening === totals.opening && ends(rows).closing === totals.closing);
  const rows =
    orders.find((o) => fitsTotals(o) && outOfOrder(o) < 0) ?? orders.find(fitsTotals) ?? orders[0]!;

  const { opening, closing } = ends(rows);
  if (totals) {
    if (opening !== totals.opening) throw totalMismatch(label, 'opening balance');
    if (closing !== totals.closing) throw totalMismatch(label, 'closing balance');
    for (const [side, total, count] of [
      ['debit', totals.debits, totals.debitCount],
      ['credit', totals.credits, totals.creditCount],
    ] as const) {
      const own = rows.filter((r) => r.side === side);
      const sum = own.reduce((s, r) => s + Math.abs(r.amount), 0);
      if (sum !== total) throw totalMismatch(label, `total of ${side}s`);
      if (own.length !== count) throw totalMismatch(label, `number of ${side}s`);
    }
  }

  const outside = rows.find((r) => r.date < period.from || r.date > period.to);
  if (outside) throw wrongDate(label, outside.at, 'outside its period');
  const late = outOfOrder(rows);
  if (late >= 0) throw wrongDate(label, rows[late]!.at, 'out of order');
  return { rows: rows.filter((r) => r.amount !== 0), opening, closing };
}

const KEY_MAX = 200;
const KEY_TEXT = 40;

/** Gives each row its fingerprint (the format is at `StatementRow.key`). */
export function withKeys(rows: readonly Omit<StatementRow, 'key'>[]): StatementRow[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const base = [
      row.date,
      row.amount,
      row.balance ?? row.time ?? '',
      row.refs[0] ?? row.description.toLowerCase().slice(0, KEY_TEXT),
    ].join('|');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { key: `${base}|${n}`.slice(0, KEY_MAX), ...row };
  });
}
