/**
 * Reading single cells of a statement (SPEC §6.8): amounts without floats, the banks' date
 * shapes, broken words, and finding rows by content. A cell that can't be read for certain stops
 * the import; it is never guessed.
 */
import { isValidDate, minorUnits, statementRef, STATEMENT_REF_MAX } from '@mm/core';
import { StatementError, type Cell, type StatementRow, type Table } from './types';

/** Where a cell is, for messages: the parser's label and the 1-based row of the table. */
export interface At {
  label: string;
  row: number;
}

export function unreadable(at: At, what: string): StatementError {
  return new StatementError(
    'unreadable',
    `The ${what} at row ${at.row} of the ${at.label} statement can't be read, so nothing was imported.`,
    at.row,
  );
}

/** For a part the statement needs that isn't there (account, period, header). */
export function missingPart(label: string, what: string): StatementError {
  return new StatementError(
    'unreadable',
    `The ${what} can't be found in the ${label} statement, so nothing was imported.`,
  );
}

/** A number as Excel shows it (15 significant digits), so 0.1 + 0.2 reads 0.3. */
const numberText = (n: number) => {
  if (Number.isSafeInteger(n)) return String(n);
  const text = n.toPrecision(15);
  return text.includes('.') && !text.includes('e') ? text.replace(/\.?0+$/, '') : text;
};

export const cellText = (cell: Cell | undefined): string =>
  cell === null || cell === undefined ? '' : typeof cell === 'number' ? numberText(cell) : cell;

/** One line: every run of white space, line breaks included, becomes one space. */
export const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** SBI breaks lines inside words: a break and the one space after it aren't part of the text. */
export const unwrap = (text: string) => oneLine(text.replace(/\r?\n ?/g, ''));

// ---------- Amounts ----------

export interface Money {
  /** Minor units, never negative: the caller decides what the mark means. */
  minor: number;
  mark: '+' | '-' | 'cr' | 'dr' | null;
}

/** The largest amount accepted, in minor units: sums of 2,000 rows stay exact. */
const MINOR_MAX = 1e12;
const PLAIN = /^\d+(?:\.\d+)?$/;
/** Commas in thousands or in lakhs; anything else (a decimal comma) isn't an amount. */
const GROUPED = /^\d{1,3}(?:,\d{2,3})*,\d{3}(?:\.\d+)?$/;

/** The amount in a cell; null when the cell is empty, undefined when it isn't an amount. */
export function parseMoney(cell: Cell | undefined, currency: string): Money | null | undefined {
  const text = cellText(cell).replace(/\s+/g, ' ').trim();
  if (text === '' || text === '-') return null;
  const m = /^([+\-−])? ?(?:₹|Rs\.?|([A-Z]{3})(?= ?\d))? ?([+\-−])? ?([\d,.]+) ?(cr|dr)?\.?$/i.exec(
    text,
  );
  if (!m) return undefined;
  const [, before, code, after, digits = '', side] = m;
  if (code && code.toUpperCase() !== currency) return undefined;
  const marks = [before, after, side].filter((x) => x !== undefined);
  if (marks.length > 1) return undefined;
  if (!PLAIN.test(digits) && !GROUPED.test(digits)) return undefined;

  const [whole = '', fraction = ''] = digits.replace(/,/g, '').split('.');
  const places = minorUnits(currency);
  const extra = fraction.slice(places);
  if (/[1-9]/.test(extra)) return undefined;
  const minor = Number(whole + fraction.slice(0, places).padEnd(places, '0'));
  if (!(minor <= MINOR_MAX)) return undefined;
  const mark = marks[0]?.toLowerCase();
  return {
    minor,
    mark:
      mark === '−'
        ? '-'
        : mark === '+' || mark === '-' || mark === 'cr' || mark === 'dr'
          ? mark
          : null,
  };
}

/** The amount in a cell, or null when it is empty. Throws when it holds anything else. */
export function money(
  cell: Cell | undefined,
  currency: string,
  at: At,
  what: string,
): Money | null {
  const value = parseMoney(cell, currency);
  if (value === undefined) throw unreadable(at, what);
  return value;
}

/** A balance the cell must hold: `-` and `DR` are below zero. */
export function balanceIn(cell: Cell | undefined, currency: string, at: At, what: string): number {
  const value = money(cell, currency, at, what);
  if (!value) throw unreadable(at, what);
  return value.mark === '-' || value.mark === 'dr' ? 0 - value.minor : value.minor;
}

// ---------- Dates ----------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_NAMES =
  /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i;

/**
 * A date as the banks write it: `03/12/26`, `03/12/2026` or `03-12-2026` (always day first),
 * `03 Dec 2026` or `03 Dec, 2026`, `03/DEC/2026`, and a real date cell (`2026-12-03`).
 * Null when the text isn't exactly one date.
 */
export function day(cell: Cell | undefined): string | null {
  if (typeof cell !== 'string') return null;
  const text = cell.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return isValidDate(text) ? text : null;
  const m = /^(\d{1,2})([/\- ])(\d{1,2}|[a-z]{3,9})(?:\2|, ?)(\d{4}|\d{2})$/i.exec(text);
  if (!m) return null;
  const [, d = '', , month = '', year = ''] = m;
  const number = /^\d/.test(month)
    ? Number(month)
    : MONTH_NAMES.test(month)
      ? MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1
      : 0;
  const date = `${year.length === 2 ? '20' : ''}${year}-${String(number).padStart(2, '0')}-${d.padStart(2, '0')}`;
  return isValidDate(date) ? date : null;
}

// ---------- Finding rows ----------

const label = (cell: Cell | undefined) => oneLine(cellText(cell)).toLowerCase();

/**
 * The first row whose filled cells are exactly these titles, in this order (case and spacing
 * apart): its index and the column of each title. Titles match on `startsWith` with `loose`.
 */
export function findTitles(
  table: Table,
  titles: readonly string[],
  { from = 0, loose = false } = {},
): { index: number; columns: number[] } | null {
  const wanted = titles.map((t) => t.toLowerCase());
  for (let index = from; index < table.rows.length; index++) {
    const row = table.rows[index]!;
    const columns = row.flatMap((cell, i) => (label(cell) === '' ? [] : [i]));
    const fits =
      columns.length === wanted.length &&
      columns.every((c, i) => {
        const text = label(row[c]);
        return loose ? text.startsWith(wanted[i]!) : text === wanted[i];
      });
    if (fits) return { index, columns };
  }
  return null;
}

/** The first row below `index` with something in it: the figures under a row of titles. */
export function rowBelow(table: Table, index: number): { index: number; cells: Cell[] } | null {
  const at = table.rows.findIndex((row, i) => i > index && row.some((c) => label(c) !== ''));
  return at < 0 ? null : { index: at, cells: table.rows[at]! };
}

/** Rows as text, one line each: a label and its value read the same in one cell or in two. */
export const rowLines = (table: Table, from: number, to: number): string[] =>
  table.rows.slice(from, to).map((row) => oneLine(row.map(cellText).join('  ')));

/** The first group of the first line that matches. */
export function findIn(lines: readonly string[], pattern: RegExp): RegExpExecArray | null {
  for (const line of lines) {
    const m = pattern.exec(line);
    if (m) return m;
  }
  return null;
}

// ---------- The rows of a bank statement ----------

export interface BankColumns {
  date: number;
  valueDate?: number;
  text: number;
  ref: number;
  debit: number;
  credit: number;
  balance: number;
}

/** A row as printed, before its text is understood. `at` is the 1-based row of the table. */
export interface PrintedRow {
  at: number;
  date: string;
  valueDate: string | null;
  /** Line breaks kept. */
  text: string;
  ref: string;
  /** Signed effect on the account; 0 only where the bank prints a zero. */
  amount: number;
  side: 'debit' | 'credit';
  balance: number;
}

/**
 * The transactions between two rows of the table. A row with a date must have a balance and an
 * amount in one of the two columns, whose sign, if any, agrees. Text alone right below a row
 * belongs to it. Repeated page headers and `****` lines are skipped, but a row that has amounts
 * and no readable date is an error, never skipped.
 */
export function bankRows(
  table: Table,
  [from, to]: readonly [number, number],
  columns: BankColumns,
  currency: string,
  parser: string,
): PrintedRow[] {
  const rows: PrintedRow[] = [];
  let last = -1;
  for (let i = from; i < to; i++) {
    const cells = table.rows[i]!;
    const at: At = { label: parser, row: i + 1 };
    const date = day(cells[columns.date]);
    if (!date) {
      const amounts = [columns.debit, columns.credit, columns.balance];
      if (amounts.some((c) => parseMoney(cells[c], currency))) throw unreadable(at, 'date');
      const filled = cells.flatMap((cell, c) => (label(cell) === '' ? [] : [c]));
      const previous = rows.at(-1);
      if (previous && last === i - 1 && filled.length === 1 && filled[0] === columns.text) {
        previous.text += ` ${cellText(cells[columns.text])}`;
        last = i;
      }
      continue;
    }
    const debit = money(cells[columns.debit], currency, at, 'debit');
    const credit = money(cells[columns.credit], currency, at, 'credit');
    if (debit?.mark === '+' || debit?.mark === 'cr') throw unreadable(at, 'debit');
    if (credit?.mark === '-' || credit?.mark === 'dr') throw unreadable(at, 'credit');
    if ((!debit && !credit) || (debit?.minor && credit?.minor)) throw unreadable(at, 'amount');
    const side = debit?.minor || !credit ? 'debit' : 'credit';

    // A reference stored as a number of more than 15 digits has lost some of them.
    const ref = cells[columns.ref];
    const valueCell = columns.valueDate === undefined ? null : cells[columns.valueDate];
    const valueDate = day(valueCell);
    if (!valueDate && label(valueCell) !== '') throw unreadable(at, 'value date');
    rows.push({
      at: at.row,
      date,
      valueDate,
      text: cellText(cells[columns.text]),
      ref: typeof ref === 'number' && !Number.isSafeInteger(ref) ? '' : cellText(ref),
      amount: side === 'debit' ? 0 - debit!.minor : credit!.minor,
      side,
      balance: balanceIn(cells[columns.balance], currency, at, 'balance'),
    });
    last = i;
  }
  return rows;
}

// ---------- Understanding the text ----------

/** What a bank's text says about a row. */
export type RowDetails = Pick<
  StatementRow,
  'refs' | 'merchant' | 'party' | 'counter' | 'hint' | 'original' | 'purchaseDate'
>;

export const NO_DETAILS: RowDetails = {
  refs: [],
  merchant: null,
  party: null,
  counter: null,
  hint: null,
  original: null,
  purchaseDate: null,
};

/** References in `statementRef` form, each once, in the order given. */
export function refsOf(...texts: readonly (string | null | undefined)[]): string[] {
  const refs = texts.map(statementRef);
  return [...new Set(refs.filter((r) => r !== null && r.length <= STATEMENT_REF_MAX))] as string[];
}

/** The first four letters of an IFSC, as a BANK_ALIASES key. */
const IFSC_BANKS: Record<string, string> = {
  HDFC: 'hdfc',
  UTIB: 'axis',
  SBIN: 'sbi',
  PUNB: 'pnb',
  DCBL: 'dcb',
  IPOS: 'indiapost',
};

/**
 * The other account from an Indian bank code (an IFSC, or its first four letters) and the number
 * printed with it. Null for a bank the app has no name for: it can't be one of the owner's
 * accounts, and its digits alone could look like one.
 */
export function counterAt(ifsc: string, number = ''): StatementRow['counter'] {
  const bank = IFSC_BANKS[ifsc.slice(0, 4).toUpperCase()];
  if (!bank) return null;
  const digits = /\d{4}$/.exec(number)?.[0];
  return digits ? { digits, bank } : { bank };
}

const currencies = new Set(Intl.supportedValuesOf('currency'));
export const isCurrency = (code: string) => currencies.has(code);

/** What a merchant charged in another currency; null when it is the account's own or unreadable. */
export function originalOf(
  code: string,
  amount: string,
  accountCurrency: string,
): StatementRow['original'] {
  if (code === accountCurrency || !isCurrency(code)) return null;
  const value = parseMoney(amount, code);
  return value?.minor ? { amount: value.minor, currency: code } : null;
}
