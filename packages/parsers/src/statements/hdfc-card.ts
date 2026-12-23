/**
 * HDFC credit card, billed statement (Excel). Everything is text, and what is printed is money
 * owed: `Cr` rows reduce it. In the app a card's debt is negative, so signs are turned round.
 */
import {
  NO_DETAILS,
  cellText,
  day,
  findIn,
  findTitles,
  missingPart,
  money,
  oneLine,
  originalOf,
  refsOf,
  rowBelow,
  rowLines,
  unreadable,
  type At,
  type RowDetails,
} from './cells';
import { totalMismatch, withKeys, wrongDate } from './check';
import type { Cell, StatementParser, StatementRow } from './types';

const LABEL = 'HDFC credit card';
const VERSION = 1;
/** The statement is in rupees; foreign spends are converted before they reach it. */
const CURRENCY = 'INR';
const TITLES = [
  'Transaction type',
  'Primary / Addon Customer Name',
  'Date & Time',
  'Description',
  'REWARDS',
  'AMT',
  'Debit / Credit',
];
const SUMMARY = [
  'Opening Bal',
  '-',
  'Payment / Credit',
  '+',
  'Purchases / Debits',
  '+',
  'Finance Charges',
  '=',
  'Total Dues',
];
/** The total due is printed rounded to the rupee. */
const ROUNDING = 100;

const PAYMENT =
  /\b(?:CREDIT CARD PAYMENT|CC PAYMENT|PAYMENT RECEIVED|AUTOPAY|TELE ?TRANSFER|NETBANKING TRANSFER)\b/i;
const CHARGE =
  /^[ICS]GST-|FCY ?MARK|\b(?:FINANCE CHARGES?|LATE (?:PAYMENT )?(?:FEE|CHARGE)S?|OVER ?LIMIT (?:FEE|CHARGE)S?|(?:ANNUAL|RENEWAL|JOINING|MEMBERSHIP|CASH ADVANCE) FEES?)\b/i;

/** What a description says. `foreign`: the row is under International. */
export function cardDetails(description: string, credit: boolean, foreign: boolean): RowDetails {
  const text = oneLine(description);
  const refs = refsOf(...[...text.matchAll(/\(Ref# ?([^)]+)\)/gi)].map((m) => m[1]));
  const details = { ...NO_DETAILS, refs };
  const shop = text.replace(/ ?\(Ref#[^)]*\)/gi, '').trim() || null;
  if (credit) {
    if (PAYMENT.test(text)) return { ...details, hint: 'card_payment' };
    if (/SURCHARGE WAIVER/i.test(text)) return { ...details, hint: 'fuel_waiver' };
    if (/\bCASH ?BACK\b/i.test(text)) return { ...details, hint: 'cashback' };
    return { ...details, merchant: shop, hint: 'refund' };
  }
  if (CHARGE.test(text)) return { ...details, hint: 'fees' };
  const original = foreign ? / ([A-Z]{3}) ?([\d,]+(?:\.\d+)?)$/.exec(shop ?? '') : null;
  return {
    ...details,
    merchant: shop,
    original: original && originalOf(original[1]!, original[2]!, CURRENCY),
  };
}

/** The day after the same day of the month before: 23 Dec gives 24 Nov, 31 Mar gives 1 Mar. */
function periodStart(statementDate: string): string {
  const [y, m, d] = statementDate.split('-').map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 2, Math.min(d, lastDay) + 1)).toISOString().slice(0, 10);
}

export const hdfcCard: StatementParser = {
  id: 'hdfc-card',
  version: VERSION,
  label: LABEL,

  detect(table) {
    const header = findTitles(table, TITLES);
    return (
      header !== null &&
      findTitles(table, SUMMARY) !== null &&
      findIn(rowLines(table, 0, header.index), /Credit Card No/i) !== null
    );
  },

  parse(table) {
    const header = findTitles(table, TITLES);
    if (!header) throw missingPart(LABEL, 'header of the transactions');
    const top = rowLines(table, 0, header.index);
    const digits = findIn(top, /Credit Card No\.?\s*:\s*[\dX*]*(\d{4})(?!\d)/i)?.[1];
    if (!digits) throw missingPart(LABEL, 'card number');
    const to = day(findIn(top, /Statement Date\s*:?\s*(\d{1,2} \w+,? \d{4}|\S+)/i)?.[1]);
    if (!to) throw missingPart(LABEL, 'statement date');

    // ---- What the bank adds up
    const titles = findTitles(table, SUMMARY);
    const figures = titles && rowBelow(table, titles.index);
    if (!titles || !figures) throw missingPart(LABEL, 'account summary');
    const atSummary: At = { label: LABEL, row: figures.index + 1 };
    const figure = (title: number, what: string) => {
      const value = money(figures.cells[titles.columns[title]!], CURRENCY, atSummary, what);
      if (!value) throw unreadable(atSummary, what);
      return value;
    };
    /** An amount owed, as a balance of the app: negative, or positive when the card is in credit. */
    const owed = (title: number, what: string) => {
      const { minor, mark } = figure(title, what);
      return mark === '-' || mark === 'cr' ? minor : 0 - minor;
    };
    const total = (title: number, what: string) => {
      const { minor, mark } = figure(title, what);
      if (mark) throw unreadable(atSummary, what);
      return minor;
    };
    const opening = owed(0, 'opening balance');
    const payments = total(2, 'total of payments and credits');
    const purchases = total(4, 'total of purchases');
    const finance = total(6, 'finance charges');
    const due = owed(8, 'total due');

    // ---- The rows, which end at the first empty first cell: tables of points and tax follow
    const [type, , dateTime, text, , amt, side] = header.columns as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const rows: Omit<StatementRow, 'key'>[] = [];
    const cardRow = (
      at: { date: string; time: string | null; amount: number; description: string },
      details: RowDetails,
    ) => rows.push({ ...at, valueDate: null, balance: null, ...details });
    const filled = (cell: Cell | undefined) => cellText(cell).trim() !== '';

    for (let i = header.index + 1; i < table.rows.length; i++) {
      const cells = table.rows[i]!;
      if (!filled(cells[type])) break;
      const at: At = { label: LABEL, row: i + 1 };
      const when = /^(.+?)(?: ?\/ ?([01]\d|2[0-3]):([0-5]\d))?$/.exec(
        oneLine(cellText(cells[dateTime])),
      );
      const date = day(when?.[1]);
      if (!date) throw unreadable(at, 'date');
      if (date > to) throw wrongDate(LABEL, at.row, 'after its statement date');
      const clock = when?.[2] ? `${when[2]}:${when[3]}` : null;

      const value = money(cells[amt], CURRENCY, at, 'amount');
      if (!value || value.mark) throw unreadable(at, 'amount');
      const mark = cellText(cells[side]).trim().toLowerCase();
      if (mark !== '' && mark !== 'cr' && mark !== 'dr') throw unreadable(at, 'debit or credit');
      if (value.minor === 0) continue;

      const credit = mark === 'cr';
      const description = oneLine(cellText(cells[text]));
      cardRow(
        {
          date,
          // Payments and charges have no time: the bank prints 00:00.
          time: clock === '00:00' ? null : clock,
          amount: credit ? value.minor : 0 - value.minor,
          description,
        },
        cardDetails(description, credit, /^international/i.test(cellText(cells[type]).trim())),
      );
    }

    // ---- Self-check
    const sum = (sign: 1 | -1) =>
      rows.reduce((s, r) => (Math.sign(r.amount) === sign ? s + Math.abs(r.amount) : s), 0);
    if (sum(1) !== payments) throw totalMismatch(LABEL, 'total of payments and credits');
    const debits = sum(-1);
    if (debits === purchases) {
      // Finance charges have a total of their own and no row here.
      if (finance > 0) {
        cardRow(
          { date: to, time: null, amount: 0 - finance, description: 'Finance charges' },
          { ...NO_DETAILS, hint: 'fees' },
        );
      }
    } else if (debits !== purchases + finance) {
      throw totalMismatch(LABEL, 'total of purchases');
    }
    const closing = opening + payments - purchases - finance;
    if (Math.abs(closing - due) > ROUNDING) throw totalMismatch(LABEL, 'total due');

    return {
      parserId: 'hdfc-card',
      parserVersion: VERSION,
      institution: 'hdfc',
      kind: 'card',
      currency: CURRENCY,
      digits,
      from: periodStart(to),
      to,
      opening,
      // Exact: the next statement opens with this figure, not with the rounded total due.
      closing,
      asOf: null,
      rows: withKeys(rows),
      check: 'full',
    };
  },
};
