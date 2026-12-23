/** HDFC bank account statement (Excel from NetBanking): text dates, unsigned amount columns. */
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
  oneLine,
  refsOf,
  rowBelow,
  rowLines,
  unreadable,
  type RowDetails,
} from './cells';
import { checkBank, withKeys, type PrintedTotals } from './check';
import type { StatementParser, Table } from './types';

const LABEL = 'HDFC bank';
const VERSION = 1;
const TITLES = [
  'Date',
  'Narration',
  'Chq./Ref.No.',
  'Value Dt',
  'Withdrawal Amt.',
  'Deposit Amt.',
  'Closing Balance',
];

/** What an HDFC narration says. Text of a kind not known here gives nothing beyond references. */
export function hdfcDetails(narration: string, ref: string, credit: boolean): RowDetails {
  const text = oneLine(narration);
  // The reference of a NEFT or RTGS payment, also inside the text.
  const inText = text.match(/\b[A-Z]{4}[A-Z0-9]{0,2}\d{10,18}\b/g) ?? [];
  const details = { ...NO_DETAILS, refs: refsOf(ref, ...inText) };

  // The owner's credit card bill: by NetBanking, or autopay.
  const bill = /^(?:IB )?BILLPAY DR-([A-Z]{4})\w*-\d{4,}[X*]+(\d{4})\b/i.exec(text);
  const autopay = /^CC \d*[X*]+(\d{4}) AUTOPAY\b/i.exec(text);
  if (!credit && (bill || autopay)) {
    const bank = bill ? /^(hdfc|axis|sbi|pnb)/i.exec(bill[1]!)?.[1]?.toLowerCase() : 'hdfc';
    const digits = (bill?.[2] ?? autopay?.[1])!;
    return {
      ...details,
      hint: 'card_payment',
      counter: { digits, card: true, ...(bank && { bank }) },
    };
  }

  const wire = /^(?:NEFT|RTGS) (?:DR|CR)-([A-Z]{4}0[A-Z0-9]{6})-(.+?)-/i.exec(text);
  if (wire) return { ...details, party: wire[2]!.trim(), counter: counterAt(wire[1]!) };

  const imps = /^IMPS-(\d{12})-(.+?)-([A-Z]{4})[A-Z0-9]*-([X*\d]+)(?:-|$)/i.exec(text);
  if (imps) {
    return {
      ...details,
      refs: refsOf(ref, imps[1]),
      party: imps[2]!.trim(),
      counter: counterAt(imps[3]!, imps[4]),
    };
  }

  const upi = /^(REV-)?UPI-(.+?)-[^@ ]+@[^-]+-([A-Z]{4})0[A-Z0-9]{6}-(\d{12})(?:-|$)/i.exec(text);
  if (upi) {
    const name = upi[2]!.trim();
    const returned = credit && upi[1] !== undefined;
    return {
      ...details,
      refs: refsOf(ref, upi[4]),
      party: name,
      merchant: !credit || returned ? name : null,
      counter: counterAt(upi[3]!),
      hint: returned ? 'refund' : null,
    };
  }

  const pos = /^(CRV )?(?:POS|ME DC SI) \d{4,}[X*]+\d{4} (.+?)(?: POS DEBIT)?$/i.exec(text);
  if (pos) return { ...details, merchant: pos[2]!, hint: credit ? 'refund' : null };

  if (!credit && /^(?:ATW|NWD|EAW)-/i.test(text)) return { ...details, hint: 'atm' };
  if (credit && /^(?:CREDIT INTEREST|INTEREST PAID|INT\.? ?PD)\b/i.test(text)) {
    return { ...details, hint: 'interest' };
  }
  const debit = /^ACH D ?- ?(.+?)-/i.exec(text);
  if (debit) return { ...details, party: debit[1]!.trim() };
  if (!credit && /\b(?:CHGS?|CHRGS?|CHARGES?|FEES?|MARKUP)\b/i.test(text)) {
    return { ...details, hint: 'fees' };
  }
  return details;
}

function printedTotals(table: Table, from: number, currency: string): PrintedTotals {
  const balances = findTitles(table, ['Opening Balance', 'Debits', 'Credits', 'Closing Bal'], {
    from,
  });
  const counts = findTitles(table, ['Dr Count', 'Cr Count'], { from });
  const figures = balances && rowBelow(table, balances.index);
  const numbers = counts && rowBelow(table, counts.index);
  if (!balances || !counts || !figures || !numbers) throw missingPart(LABEL, 'summary');

  const at = { label: LABEL, row: figures.index + 1 };
  const total = (i: number, what: string) => {
    const value = money(figures.cells[balances.columns[i]!], currency, at, what);
    if (!value || value.mark) throw unreadable(at, what);
    return value.minor;
  };
  const count = (i: number, what: string) => {
    const text = cellText(numbers.cells[counts.columns[i]!]).trim();
    if (!/^\d+$/.test(text)) throw unreadable({ label: LABEL, row: numbers.index + 1 }, what);
    return Number(text);
  };
  return {
    opening: balanceIn(figures.cells[balances.columns[0]!], currency, at, 'opening balance'),
    debits: total(1, 'total of debits'),
    credits: total(2, 'total of credits'),
    closing: balanceIn(figures.cells[balances.columns[3]!], currency, at, 'closing balance'),
    debitCount: count(0, 'number of debits'),
    creditCount: count(1, 'number of credits'),
  };
}

export const hdfcBank: StatementParser = {
  id: 'hdfc-bank',
  version: VERSION,
  label: LABEL,

  detect(table) {
    const header = findTitles(table, TITLES);
    if (!header) return false;
    const top = rowLines(table, 0, header.index);
    return findIn(top, /\bHDFC BANK\b/i) !== null && findIn(top, /Statement of account/i) !== null;
  },

  parse(table) {
    const header = findTitles(table, TITLES);
    if (!header) throw missingPart(LABEL, 'header of the transactions');
    const top = rowLines(table, 0, header.index);
    const digits = findIn(top, /Account No\s*:\s*[\dX*]*(\d{4})(?!\d)/i)?.[1];
    if (!digits) throw missingPart(LABEL, 'account number');
    const currency = findIn(top, /Currency\s*:\s*([A-Z]{3})\b/i)?.[1]?.toUpperCase();
    if (!currency) throw missingPart(LABEL, 'currency');
    const period = findIn(top, /Statement From\s*:\s*(\S+)\s+To\s*:\s*(\S+)/i);
    const from = day(period?.[1]);
    const to = day(period?.[2]);
    if (!from || !to) throw missingPart(LABEL, 'period');

    const end = table.rows.findIndex(
      (row, i) => i > header.index && row.some((c) => /^\s*STATEMENT SUMMARY\b/i.test(cellText(c))),
    );
    if (end < 0) throw missingPart(LABEL, 'summary');
    const [date, text, ref, valueDate, debit, credit, balance] = header.columns as [
      number,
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
      { date, text, ref, valueDate, debit, credit, balance },
      currency,
      LABEL,
    );
    const totals = printedTotals(table, end, currency);
    const { rows, opening, closing } = checkBank(LABEL, printed, { from, to }, totals);
    return {
      parserId: 'hdfc-bank',
      parserVersion: VERSION,
      institution: 'hdfc',
      kind: 'bank',
      currency,
      digits,
      from,
      to,
      opening,
      closing,
      asOf: null,
      rows: withKeys(
        rows.map((r) => ({
          date: r.date,
          valueDate: r.valueDate,
          time: null,
          amount: r.amount,
          balance: r.balance,
          description: oneLine(r.text),
          ...hdfcDetails(r.text, r.ref, r.amount > 0),
        })),
      ),
      check: 'full',
    };
  },
};
