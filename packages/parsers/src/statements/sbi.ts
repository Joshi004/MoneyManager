/**
 * SBI account statement (Excel). Seen so far only as a Numbers copy of the bank's file, so rows
 * are found by content, and dates and amounts are read as text or as real cells. Its header
 * prints the balance on the day of download, which isn't the period's closing balance.
 */
import {
  NO_DETAILS,
  balanceIn,
  bankRows,
  cellText,
  counterAt,
  day,
  findIn,
  findTitles,
  missingPart,
  money,
  parseMoney,
  refsOf,
  rowBelow,
  rowLines,
  unreadable,
  unwrap,
  type RowDetails,
} from './cells';
import { checkBank, withKeys, type PrintedTotals } from './check';
import type { ParsedStatement, StatementParser, Table } from './types';

const LABEL = 'SBI';
const VERSION = 1;
const TITLES = ['Date', 'Details', 'Ref No/Cheque No', 'Debit', 'Credit', 'Balance'];
/** The start of each title: the rest is "(₹)". */
const SUMMARY = [
  'Brought Forward',
  'Dr Count',
  'Cr Count',
  'Total Debits',
  'Total Credits',
  'Closing Balance',
];

/** What an SBI narration says, broken words already joined. */
export function sbiDetails(text: string, ref: string, credit: boolean): RowDetails {
  const details = { ...NO_DETAILS, refs: refsOf(ref) };

  // NEFT*HDFC0000001*TESTH00000000001*NAME *…
  const wire = /\b(?:NEFT|RTGS)\*([A-Z]{4}0[A-Z0-9]{6})\*([A-Z0-9]+)\*([^*]+)/i.exec(text);
  if (wire) {
    return {
      ...details,
      refs: refsOf(ref, wire[2]),
      party: wire[3]!.trim(),
      counter: counterAt(wire[1]!),
    };
  }

  // UPI/DR/412345678901/NAME/HDFC/…
  const upi = /\bUPI\/(DR|CR|REV)\/(\d{12})\/([^/]+)(?:\/([A-Z]{4})\b)?/i.exec(text);
  if (upi) {
    const name = upi[3]!.trim();
    const returned = credit && /rev/i.test(upi[1]!);
    return {
      ...details,
      refs: refsOf(ref, upi[2]),
      party: name,
      merchant: !credit || returned ? name : null,
      counter: upi[4] ? counterAt(upi[4]) : null,
      hint: returned ? 'refund' : null,
    };
  }

  // IMPS/412345678901/HDFC-xx234-NAME/…
  const imps = /\bIMPS\/(\d{12})\/([A-Z]{4})[A-Z0-9]*-([X*\d]+)-([^/]+)/i.exec(text);
  if (imps) {
    return {
      ...details,
      refs: refsOf(ref, imps[1]),
      party: imps[4]!.trim(),
      counter: counterAt(imps[2]!, imps[3]),
    };
  }

  // Between SBI accounts: DIRECT DR 0012345678901 OF Mr. NAME AT 01234 BRANCH. The number is the
  // other account, the same each time, so it isn't a reference.
  const direct =
    /\bDIRECT (?:DR|CR) \d*(\d{4}) OF (?:(?:Mr|Mrs|Ms|Dr)\.? )?(.+?)(?: AT \d+\b|$)/i.exec(text);
  if (direct) {
    return { ...details, party: direct[2]!.trim(), counter: { digits: direct[1]!, bank: 'sbi' } };
  }

  if (credit && /\bINTEREST\b/i.test(text)) return { ...details, hint: 'interest' };
  if (!credit && /\bATM (?:WDL|CASH)\b|\bCASH WITHDRAWAL\b/i.test(text)) {
    return { ...details, hint: 'atm' };
  }
  if (!credit && /\b(?:CHARGES?|CHGS?|CHRGS?|FEES?|AMC)\b/i.test(text)) {
    return { ...details, hint: 'fees' };
  }
  return details;
}

function printedTotals(table: Table, from: number, currency: string): PrintedTotals {
  const titles = findTitles(table, SUMMARY, { from, loose: true });
  const figures = titles && rowBelow(table, titles.index);
  if (!titles || !figures) throw missingPart(LABEL, 'summary');
  const at = { label: LABEL, row: figures.index + 1 };
  const cell = (i: number) => figures.cells[titles.columns[i]!];
  const total = (i: number, what: string) => {
    const value = money(cell(i), currency, at, what);
    if (!value || value.mark === '-' || value.mark === '+') throw unreadable(at, what);
    return value.minor;
  };
  const count = (i: number, what: string) => {
    const text = cellText(cell(i)).trim();
    if (!/^\d+$/.test(text)) throw unreadable(at, what);
    return Number(text);
  };
  return {
    opening: balanceIn(cell(0), currency, at, 'balance brought forward'),
    debitCount: count(1, 'number of debits'),
    creditCount: count(2, 'number of credits'),
    debits: total(3, 'total of debits'),
    credits: total(4, 'total of credits'),
    closing: balanceIn(cell(5), currency, at, 'closing balance'),
  };
}

/**
 * The balance on the day of download, when that is after the period. Not used while something is
 * uncleared: the clear balance then leaves out money the running balance counts.
 */
function balanceToday(
  top: readonly string[],
  to: string,
  currency: string,
): ParsedStatement['asOf'] {
  const date = day(findIn(top, /Date of Statement\s*:\s*(\S+)/i)?.[1]);
  const amountAt = (label: string) =>
    parseMoney(
      findIn(top, new RegExp(`${label}\\s*:\\s*(-?[\\d,.]+ ?(?:CR|DR)?)(?![\\w.])`, 'i'))?.[1],
      currency,
    );
  const clear = amountAt('(?<!un)clear(?:ed)? balance');
  const uncleared = amountAt('uncleared amount');
  if (!date || date <= to || !clear || uncleared?.minor) return null;
  const below = clear.mark === '-' || clear.mark === 'dr';
  return { date, balance: below ? 0 - clear.minor : clear.minor };
}

export const sbi: StatementParser = {
  id: 'sbi',
  version: VERSION,
  label: LABEL,

  detect(table) {
    const header = findTitles(table, TITLES);
    return (
      header !== null &&
      findIn(rowLines(table, 0, header.index), /State Bank of India|\bSBIN0|@sbi\./i) !== null
    );
  },

  parse(table) {
    const header = findTitles(table, TITLES);
    if (!header) throw missingPart(LABEL, 'header of the transactions');
    const top = rowLines(table, 0, header.index);
    const digits = findIn(top, /Account Number\s*:\s*[\dX*]*(\d{4})(?!\d)/i)?.[1];
    if (!digits) throw missingPart(LABEL, 'account number');
    const currency = findIn(top, /Currency\s*:\s*([A-Z]{3})\b/i)?.[1]?.toUpperCase();
    if (!currency) throw missingPart(LABEL, 'currency');
    const period = findIn(top, /Statement From\s*:\s*(\S+)\s+to\s*:?\s*(\S+)/i);
    const from = day(period?.[1]);
    const to = day(period?.[2]);
    if (!from || !to) throw missingPart(LABEL, 'period');

    const end = table.rows.findIndex(
      (row, i) => i > header.index && row.some((c) => /^\s*Statement Summary\b/i.test(cellText(c))),
    );
    if (end < 0) throw missingPart(LABEL, 'summary');
    const [date, text, ref, debit, credit, balance] = header.columns as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const printed = bankRows(
      table,
      [header.index + 1, end],
      { date, text, ref, debit, credit, balance },
      currency,
      LABEL,
    );
    const totals = printedTotals(table, end, currency);
    const { rows, opening, closing } = checkBank(LABEL, printed, { from, to }, totals);
    return {
      parserId: 'sbi',
      parserVersion: VERSION,
      institution: 'sbi',
      kind: 'bank',
      currency,
      digits,
      from,
      to,
      opening,
      closing,
      asOf: balanceToday(top, to, currency),
      rows: withKeys(
        rows.map((r) => {
          const description = unwrap(r.text);
          return {
            date: r.date,
            valueDate: null,
            time: null,
            amount: r.amount,
            balance: r.balance,
            description,
            ...sbiDetails(description, r.ref, r.amount > 0),
          };
        }),
      ),
      check: 'full',
    };
  },
};
