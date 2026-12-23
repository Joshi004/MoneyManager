/**
 * Mashreq account statement (Excel), personal and business: everything is text and amounts are
 * signed. The bank prints no opening, closing or totals, so only the running balances are
 * checked (`chain`).
 */
import {
  NO_DETAILS,
  bankRows,
  day,
  findIn,
  findTitles,
  isCurrency,
  missingPart,
  oneLine,
  originalOf,
  refsOf,
  rowLines,
  type RowDetails,
} from './cells';
import { checkBank, withKeys } from './check';
import type { StatementParser, StatementRow } from './types';

const LABEL = 'Mashreq';
const VERSION = 1;
const TITLES = [
  'Date',
  'Value Date',
  'Reference Number',
  'Description',
  'Credit',
  'Debit',
  'Balance',
];
const HEADING = /^Account transactions Statement\b/i;
const PERIOD = /Account Transactions for the period\s*:?\s*(.+?) to (.+)$/i;

/** The bank code inside an IBAN of the UAE (AE, 2 check digits, 3 of the bank, 16 of the account). */
const MASHREQ_IBAN = /^AE\d{2}033\d{16}$/;

/**
 * The other account from the number printed. An IBAN of another bank gives nothing: it isn't one
 * of the owner's accounts here, and its last digits alone could look like one.
 */
function counterOf(number: string): StatementRow['counter'] {
  if (/^[A-Z]{2}/.test(number)) {
    return MASHREQ_IBAN.test(number) ? { digits: number.slice(-4), bank: 'mashreq' } : null;
  }
  return { digits: number.slice(-4) };
}

/** "SHOP DEIRA AED DUBAI" → "SHOP DEIRA": the shop ends at the last currency code before the city. */
function shopIn(place: string): string {
  const words = place.split(' ');
  const code = words.findLastIndex((w, i) => i > 0 && i < words.length - 1 && isCurrency(w));
  return (code < 0 ? words : words.slice(0, code)).join(' ');
}

/** What a Mashreq description says. Its line breaks separate parts; no word is broken. */
export function mashreqDetails(
  description: string,
  ref: string,
  credit: boolean,
  currency: string,
): RowDetails {
  const text = oneLine(description);
  const srn = /\bSRN: ?([A-Z0-9]+)/i.exec(text)?.[1];
  const details = { ...NO_DETAILS, refs: refsOf(ref, srn) };

  // Visa Purchase 001 02/DEC/2026 123456 SHOP CITY AED DUBAI AED 12.5 1234
  const spend =
    /^(?:Visa|Mastercard|Card|POS) (Purchase|Refund|Reversal)\b.*? (\d{1,2}\/[A-Z]{3}\/\d{4}) \d{6} (.+) ([A-Z]{3}) ([\d,.]+) \d{4}$/i.exec(
      text,
    );
  if (spend) {
    const [, kind = '', bought = '', place = '', code = '', amount = ''] = spend;
    return {
      ...details,
      purchaseDate: day(bought),
      merchant: shopIn(place),
      original: originalOf(code.toUpperCase(), amount, currency),
      hint: credit && !/^purchase$/i.test(kind) ? 'refund' : null,
    };
  }

  // Between Mashreq accounts: FUND TRANSFER - 010000001234 - NAME-AED-0100001-010000001234 …
  const own = /\bFUND TRANSFER - (\d{8,}) - (.+?)-[A-Z]{3}-\d+-\d+/i.exec(text);
  if (own) {
    return {
      ...details,
      party: own[2]!.trim(),
      counter: { digits: own[1]!.slice(-4), bank: 'mashreq' },
    };
  }

  // Sent to another bank: IPP TRANSFER AE… - NAME - /REF/ PURPOSE - TRACE
  const sent = /^IPP TRANSFER ([A-Z]{2}\d{2}[A-Z0-9]+) - (.+?) - (?:.* - (\S+)$)?/i.exec(text);
  if (sent) {
    return {
      ...details,
      refs: refsOf(ref, srn, sent[3]),
      party: sent[2]!.trim(),
      counter: counterOf(sent[1]!.toUpperCase()),
    };
  }

  // Received: Inward Remittance FUND TRANSFER /ACCOUNT, then "1/NAME" or "NAME", then /CODE/…
  const received =
    /^Inward Remittance FUND TRANSFER \/([A-Z0-9]{8,}) (?:\d\/)?(.+?) ?(?:\/[A-Z]{3}(?:\/|$)|$)/i.exec(
      text,
    );
  if (received) {
    const record = /\/REC\/([A-Z0-9]+)/i.exec(text)?.[1];
    return {
      ...details,
      refs: refsOf(ref, srn, record),
      party: received[2]!.trim(),
      counter: counterOf(received[1]!.toUpperCase()),
    };
  }

  if (!credit && /\bATM\b.*\b(?:WITHDRAWAL|CASH)\b|\bCASH WITHDRAWAL\b/i.test(text)) {
    return { ...details, hint: 'atm' };
  }
  if (credit && /^(?:CREDIT )?INTEREST\b/i.test(text)) return { ...details, hint: 'interest' };
  if (!credit && /^(?:VAT|(?:[A-Z]+ )?(?:FEES?|CHARGES?))\b/i.test(text)) {
    return { ...details, hint: 'fees' };
  }
  return details;
}

export const mashreq: StatementParser = {
  id: 'mashreq',
  version: VERSION,
  label: LABEL,

  detect(table) {
    // The file doesn't name the bank: its heading, the period's label and the header do.
    const header = findTitles(table, TITLES);
    if (!header) return false;
    const top = rowLines(table, 0, header.index);
    return findIn(top, HEADING) !== null && findIn(top, PERIOD) !== null;
  },

  parse(table) {
    const header = findTitles(table, TITLES);
    if (!header) throw missingPart(LABEL, 'header of the transactions');
    const top = rowLines(table, 0, header.index);
    const digits = findIn(top, /^Account Number\s*:?\s*[\dX*]*(\d{4})$/i)?.[1];
    if (!digits) throw missingPart(LABEL, 'account number');
    const currency = findIn(top, /^Account Currency\s*:?\s*([A-Z]{3})$/i)?.[1]?.toUpperCase();
    if (!currency || !isCurrency(currency)) throw missingPart(LABEL, 'currency');
    const period = findIn(top, PERIOD);
    const from = day(period?.[1]);
    const to = day(period?.[2]);
    if (!from || !to) throw missingPart(LABEL, 'period');

    const [date, valueDate, ref, text, credit, debit, balance] = header.columns as [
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
      [header.index + 1, table.rows.length],
      { date, valueDate, ref, text, credit, debit, balance },
      currency,
      LABEL,
    );
    const { rows, opening, closing } = checkBank(LABEL, printed, { from, to }, null);
    return {
      parserId: 'mashreq',
      parserVersion: VERSION,
      institution: 'mashreq',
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
          ...mashreqDetails(r.text, r.ref, r.amount > 0, currency),
        })),
      ),
      check: 'chain',
    };
  },
};
