/**
 * Axis bank account statement (Excel from Internet Banking): text dates, and amounts as text
 * padded with spaces. The bank prints no opening, closing or totals, so only the running balances
 * are checked (`chain`), and the serial numbers of the rows.
 *
 * The owner's sample has only an interest and a card refund row. The other kinds of text below
 * come from public sources, the bank's SMS and the legend in the file, and are unverified
 * (DESIGN.md §25).
 */
import {
  NO_DETAILS,
  bankRows,
  cellText,
  day,
  findIn,
  findTitles,
  missingPart,
  oneLine,
  refsOf,
  rowLines,
  type RowDetails,
} from './cells';
import { checkBank, rowMismatch, withKeys } from './check';
import type { StatementParser } from './types';

const LABEL = 'Axis bank';
const VERSION = 1;
/** Not printed anywhere in the file. */
const CURRENCY = 'INR';
const TITLES = ['SRL NO', 'Tran Date', 'CHQNO', 'PARTICULARS', 'DR', 'CR', 'BAL', 'SOL'];
const ACCOUNT = /Statement of Axis Account No\s*[-:]\s*[\dX*]*(\d{4})(?!\d)/i;
const PERIOD = /\bFrom\s*:\s*([\d-]+)\s+To\s*:\s*([\d-]+)/i;

/** What an Axis narration says. Text of a kind not known here gives nothing. */
export function axisDetails(narration: string, ref: string, credit: boolean): RowDetails {
  const text = oneLine(narration);
  const details = { ...NO_DETAILS, refs: refsOf(ref) };

  // Seen: SB:<own account>:Int.Pd:01-07-2026 to 30-09-2026
  if (credit && /^SB:\d+:Int\.Pd\b/i.test(text)) return { ...details, hint: 'interest' };

  // Seen: CREDIT BALANCE REFUND <16 digits>-4321, from the owner's credit card with these last
  // digits. The long number isn't known to be different each time, so it isn't a reference.
  const refund = /^CREDIT BALANCE REFUND \d+-(\d{4})$/i.exec(text);
  if (credit && refund) {
    return {
      ...details,
      hint: 'card_payment',
      counter: { digits: refund[1]!, bank: 'axis', card: true },
    };
  }

  // ---- Unverified from here on.

  // A credit card's bill: CreditCard Payment XX 4321, or at a branch, without the card.
  const bill = /^CreditCard Payment\b(?: X+ ?(\d{4})\b)?|^BRN-(?:Card Payment|PYMT-CARD)\b/i.exec(
    text,
  );
  if (!credit && bill) {
    const digits = bill[1];
    return { ...details, hint: 'card_payment', counter: digits ? { digits, card: true } : null };
  }

  // NEFT/AXTB000000000001/NAME/… A form with another word before the reference isn't read.
  const wire = /^NEFT\/([A-Z]{0,6}\d[A-Z0-9]{7,})\/([^/]+)/i.exec(text);
  if (wire) return { ...details, refs: refsOf(ref, wire[1]), party: wire[2]!.trim() || null };

  // UPI/P2M/412345678901/NAME/… and IMPS/P2A/412345678901/NAME/…: names are cut short, and what
  // follows changes its order (bank and note), so neither is read.
  const paid = /^(UPI|IMPS)\/P2[AM]\/(\d{12})\/([^/]+)/i.exec(text);
  if (paid) {
    const name = paid[3]!.trim() || null;
    return {
      ...details,
      refs: refsOf(ref, paid[2]),
      party: name,
      merchant: !credit && /^UPI$/i.test(paid[1]!) ? name : null,
    };
  }

  const online = /^ECOM PUR\/([^/]+)\//i.exec(text);
  if (!credit && online) return { ...details, merchant: online[1]!.trim() || null };

  if (!credit && /^(?:ATM-CASH|CWDR)\b/i.test(text)) return { ...details, hint: 'atm' };
  if (!credit && /^(?:Consolidated Charges|GST @ ?[\d.]+% on Charge)/i.test(text)) {
    return { ...details, hint: 'fees' };
  }
  return details;
}

export const axisBank: StatementParser = {
  id: 'axis-bank',
  version: VERSION,
  label: LABEL,

  detect(table) {
    const header = findTitles(table, TITLES);
    return (
      header !== null && findIn(rowLines(table, 0, header.index), /\bAxis Account No\b/i) !== null
    );
  },

  parse(table) {
    const header = findTitles(table, TITLES);
    if (!header) throw missingPart(LABEL, 'header of the transactions');
    const top = rowLines(table, 0, header.index);
    const digits = findIn(top, ACCOUNT)?.[1];
    if (!digits) throw missingPart(LABEL, 'account number');
    const period = findIn(top, PERIOD);
    const from = day(period?.[1]);
    const to = day(period?.[2]);
    if (!from || !to) throw missingPart(LABEL, 'period');

    const [serial, date, ref, text, debit, credit, balance] = header.columns as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    // Below the rows are only disclaimers and a legend, in the first column.
    const printed = bankRows(
      table,
      [header.index + 1, table.rows.length],
      { date, text, ref, debit, credit, balance },
      CURRENCY,
      LABEL,
    );
    // Without totals, this is what shows that rows are missing at the start, or cancel out.
    const gap = printed.find(
      (r, i) => cellText(table.rows[r.at - 1]![serial]).trim() !== String(i + 1),
    );
    if (gap) throw rowMismatch(LABEL, gap.at);

    const { rows, opening, closing } = checkBank(LABEL, printed, { from, to }, null);
    return {
      parserId: 'axis-bank',
      parserVersion: VERSION,
      institution: 'axis',
      kind: 'bank',
      currency: CURRENCY,
      digits,
      from,
      to,
      opening,
      closing,
      asOf: null,
      rows: withKeys(
        rows.map((r) => ({
          date: r.date,
          valueDate: null,
          time: null,
          amount: r.amount,
          balance: r.balance,
          description: oneLine(r.text),
          ...axisDetails(r.text, r.ref, r.amount > 0),
        })),
      ),
      check: 'chain',
    };
  },
};
