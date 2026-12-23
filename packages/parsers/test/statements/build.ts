/**
 * Synthetic statements in the banks' layouts, as `.xls` (BIFF8) or `.xlsx` files. Used by the
 * parser tests and by the E2E tests of the review. Every name, number and shop is invented.
 *
 *   const grid = hdfcBankGrid({ from: '2026-12-01', to: '2026-12-31', opening: 1_000_000, rows });
 *   const bytes = await workbook(grid, 'xlsx');
 *
 * Amounts are the signed effect on the account in minor units, as the parsers return them; the
 * grid holds what the bank prints. A test can change any cell of a grid before writing it.
 */

/** A real date cell, as opposed to text. */
export interface DateCell {
  date: string;
}
export type GridCell = string | number | null | DateCell;
export type Grid = GridCell[][];

export interface BuildRow {
  /** Booking date, YYYY-MM-DD. */
  date: string;
  amount: number;
  text: string;
  ref?: string;
  valueDate?: string;
  /** Cards: HH:MM, 00:00 when left out. */
  time?: string;
  /** Cards: under International. */
  foreign?: boolean;
}

export interface BuildStatement {
  from: string;
  to: string;
  opening: number;
  rows: BuildRow[];
  /** The account's or card's number; its last 4 digits identify it. */
  number?: string;
  holder?: string;
}

const HOLDER = 'ASHA TESTER';

/** Minor units as text, `1234567` → `12,34,567.00`, without floats. */
export function printed(minor: number, commas: 'lakhs' | 'thousands' | 'none' = 'none'): string {
  const text = String(Math.abs(minor)).padStart(3, '0');
  const whole = text.slice(0, -2);
  const grouped =
    commas === 'none' || whole.length <= 3
      ? whole
      : `${whole.slice(0, -3).replace(commas === 'lakhs' ? /\B(?=(\d{2})+$)/g : /\B(?=(\d{3})+$)/g, ',')},${whole.slice(-3)}`;
  return `${grouped}.${text.slice(-2)}`;
}

/** The number cell a bank would store: the double nearest to the printed decimal. */
export const numeric = (minor: number) => Number(`${minor < 0 ? '-' : ''}${printed(minor)}`);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2026-12-03` as `dd/mm/yy`, `dd/mm/yyyy`, `dd-mm-yyyy` or `dd Mon yyyy`. */
export function printedDate(
  date: string,
  shape: 'dd/mm/yy' | 'dd/mm/yyyy' | 'dd-mm-yyyy' | 'dd Mon yyyy',
): string {
  const [y = '', m = '', d = ''] = date.split('-');
  if (shape === 'dd/mm/yy') return `${d}/${m}/${y.slice(2)}`;
  if (shape === 'dd/mm/yyyy') return `${d}/${m}/${y}`;
  if (shape === 'dd-mm-yyyy') return `${d}-${m}-${y}`;
  return `${d} ${MONTHS[Number(m) - 1]} ${y}`;
}

const sum = (rows: readonly BuildRow[], sign: 1 | -1) =>
  rows.reduce((s, r) => (Math.sign(r.amount) === sign ? s + Math.abs(r.amount) : s), 0);
const count = (rows: readonly BuildRow[], sign: 1 | -1) =>
  rows.filter((r) => Math.sign(r.amount) === sign).length;

/** The rows with the balance after each. */
function running(s: BuildStatement): (BuildRow & { balance: number })[] {
  let balance = s.opening;
  return s.rows.map((r) => ({ ...r, balance: (balance += r.amount) }));
}

/** A row of cells at the given columns, empty in between. */
function at(cells: Record<number, GridCell>): GridCell[] {
  const last = Math.max(...Object.keys(cells).map(Number));
  return Array.from({ length: last + 1 }, (_, i) => cells[i] ?? null);
}

// ---------- Axis bank ----------

export const AXIS_TITLES = [
  'SRL NO ',
  'Tran Date ',
  'CHQNO',
  'PARTICULARS ',
  'DR ',
  'CR ',
  'BAL ',
  'SOL ',
];

export function axisBankGrid(s: BuildStatement): Grid {
  const { number = '900000000006789', holder = HOLDER } = s;
  const padded = (minor: number) => `${minor < 0 ? '-' : ''}${printed(minor)}`.padStart(21);
  return [
    [`Name :- ${holder}`],
    ['Joint Holder :- Not Available'],
    ['1 TEST STREET'],
    ['TESTTOWN-000001'],
    ['Customer ID :- 900000001'],
    ['IFSC Code :- UTIB0000001'],
    ['MICR Code :- 000000001'],
    [
      `Statement of Axis Account No - ${number} for the period (From : ${printedDate(s.from, 'dd-mm-yyyy')}  To : ${printedDate(s.to, 'dd-mm-yyyy')}) `,
    ],
    [],
    AXIS_TITLES,
    ...running(s).map((r, i): GridCell[] => [
      i + 1,
      printedDate(r.date, 'dd-mm-yyyy'),
      r.ref ?? null,
      r.text,
      r.amount < 0 ? padded(-r.amount) : ' ',
      r.amount > 0 ? padded(r.amount) : ' ',
      padded(r.balance),
      '001',
    ]),
    [],
    ['Unless the constituent brings to the notice of the bank any discrepancy, it is correct.'],
    ['REGISTERED OFFICE - TEST BANK LTD, 1 TEST STREET . 000001.'],
    [],
    ['Legend :'],
    ['CWDR-Cash Withdrawal through ATM'],
    ['Int.pd-Interest paid to customer'],
    [],
    ['This is a system generated output and requires no signature.'],
  ];
}

// ---------- HDFC bank ----------

const STARS = [
  '*'.repeat(8),
  '*'.repeat(34),
  '*'.repeat(12),
  '*'.repeat(8),
  '*'.repeat(18),
  '*'.repeat(18),
  '*'.repeat(18),
];
export const HDFC_TITLES = [
  'Date',
  'Narration',
  'Chq./Ref.No.',
  'Value Dt',
  'Withdrawal Amt.',
  'Deposit Amt.',
  'Closing Balance',
];

export function hdfcBankGrid(s: BuildStatement): Grid {
  const { number = '50100000001234', holder = HOLDER } = s;
  const rows = running(s);
  const closing = rows.at(-1)?.balance ?? s.opening;
  return [
    ['HDFC BANK Ltd.          Page No .:   1          Statement of accounts'],
    [],
    at({ 4: 'Account Branch :TESTBRANCH' }),
    at({ 0: `MS      ${holder}`, 4: 'Address :1 TEST STREET' }),
    at({ 4: 'Phone no. :18000000/18000001' }),
    at({ 0: 'JOINT HOLDERS :', 4: 'OD Limit :0   Currency :INR' }),
    at({ 4: `Account No :${number}   TEST ACCOUNT` }),
    at({
      0: `Statement From  :  ${printedDate(s.from, 'dd/mm/yyyy')}         To  :  ${printedDate(s.to, 'dd/mm/yyyy')}`,
      4: 'A/C Open Date :01/01/2020',
    }),
    at({ 4: 'RTGS/NEFT IFSC :HDFC0000001   MICR :100000001' }),
    [],
    ['*'.repeat(180)],
    HDFC_TITLES,
    STARS,
    ...rows.map((r): GridCell[] => [
      printedDate(r.date, 'dd/mm/yy'),
      r.text,
      r.ref ?? '0'.repeat(16),
      printedDate(r.valueDate ?? r.date, 'dd/mm/yy'),
      r.amount < 0 ? numeric(-r.amount) : null,
      r.amount > 0 ? numeric(r.amount) : null,
      numeric(r.balance),
    ]),
    [],
    STARS,
    ['*'.repeat(120)],
    [],
    ['STATEMENT SUMMARY  :-'],
    at({ 0: 'Opening Balance', 4: 'Debits', 5: 'Credits', 6: 'Closing Bal' }),
    at({
      0: numeric(s.opening),
      4: numeric(sum(rows, -1)),
      5: numeric(sum(rows, 1)),
      6: numeric(closing),
    }),
    [],
    at({ 4: 'Dr Count', 5: 'Cr Count' }),
    at({ 4: count(rows, -1), 5: count(rows, 1) }),
    [],
    ['Generated On:', '31-DEC-2026 10:00:00', 'Generated By:', '100000001'],
    ['HDFC BANK LIMITED.'],
    ['*Closing balance includes funds earmarked for hold and uncleared funds'],
    ['---  End Of Statement ---'],
  ];
}

// ---------- HDFC credit card ----------

export interface BuildCard extends Omit<BuildStatement, 'from'> {
  /** Charges with a total of their own in the summary (minor units, > 0). */
  finance?: number;
}

/** `to` is the statement date; `opening` is negative for money owed. */
export function hdfcCardGrid(s: BuildCard): Grid {
  const { number = '400000XXXXXX4321', holder = HOLDER, finance = 0, rows } = s;
  const owed = -s.opening - sum(rows, 1) + sum(rows, -1) + finance;
  const amount = (minor: number) => printed(minor, 'lakhs');
  // The bank rounds the total due to the rupee.
  const due = `${owed < 0 ? '-' : ''}${amount(Math.round(Math.abs(owed) / 100) * 100)}`;
  const [d = '', mon = '', y = ''] = printedDate(s.to, 'dd Mon yyyy').split(' ');
  return [
    at({ 0: 'Name', 4: holder }),
    at({ 0: 'Address', 4: '1 TEST STREET', 13: `Credit Card No.: ${number}` }),
    at({ 0: 'Payment Due Date', 4: `09 ${mon}, ${y}` }),
    at({ 0: 'Statement Date', 4: `${d} ${mon}, ${y}` }),
    at({ 0: 'Total Amount Due', 4: due, 10: 'Past Dues (If any)' }),
    at({ 0: 'Credit Limit', 4: '5,00,000', 10: '0.00' }),
    [],
    ['Account Summary'],
    at({
      0: 'Opening Bal',
      4: '-',
      5: 'Payment / Credit',
      9: '+',
      10: 'Purchases / Debits',
      14: '+',
      15: 'Finance Charges',
      19: '=',
      20: 'Total Dues',
    }),
    at({
      0: `${s.opening > 0 ? '-' : ''}${amount(s.opening)}`,
      5: amount(sum(rows, 1)),
      10: amount(sum(rows, -1)),
      15: amount(finance),
      20: due,
    }),
    [],
    [],
    at({
      0: 'Transaction type',
      4: 'Primary / Addon Customer Name',
      9: 'Date & Time',
      12: 'Description',
      18: 'REWARDS',
      20: 'AMT',
      23: 'Debit / Credit',
    }),
    ...rows.map((r) =>
      at({
        0: r.foreign ? 'International' : 'Domestic',
        4: `${holder}       `,
        9: `${printedDate(r.date, 'dd/mm/yyyy')} / ${r.time ?? '00:00'}`,
        12: `${r.text} `,
        18: r.time ? '+ 12' : null,
        20: amount(r.amount),
        23: r.amount > 0 ? 'Cr' : null,
      }),
    ),
    [],
    ['Reward Points Summary'],
    at({ 0: 'Opening Balance', 4: 'Points\nEarned', 14: 'Reward Points' }),
    at({ 0: '1,000', 4: '250', 14: '1,250' }),
    [],
    ['GST Summary'],
    at({ 0: 'IGST', 5: 'CGST', 10: 'SGST', 15: 'Reversal', 20: 'Total' }),
    at({ 0: '18', 5: '0', 10: '0', 15: '0', 20: '18' }),
  ];
}

// ---------- Mashreq ----------

export interface BuildMashreq extends BuildStatement {
  currency?: string;
}

export function mashreqGrid(s: BuildMashreq): Grid {
  const { number = '010000005678', holder = HOLDER, currency = 'AED' } = s;
  const signed = (minor: number) => `${minor < 0 ? '-' : '+'}${printed(minor, 'thousands')}`;
  return [
    [],
    at({ 1: 'Account transactions Statement Report' }),
    [],
    ['Account Holder Name', holder],
    ['Account Number', number],
    ['Account Type', 'TESTAC'],
    ['Customer Number', '010000001'],
    ['Account Currency', currency],
    ['Account Holder Address'],
    [
      'Account Transactions for the period',
      ` ${printedDate(s.from, 'dd Mon yyyy')} to ${printedDate(s.to, 'dd Mon yyyy')}`,
    ],
    [],
    ['Date', 'Value Date', 'Reference Number', 'Description', 'Credit', 'Debit', 'Balance'],
    ...running(s).map((r): GridCell[] => [
      printedDate(r.date, 'dd Mon yyyy'),
      printedDate(r.valueDate ?? r.date, 'dd Mon yyyy'),
      r.ref ?? null,
      r.text,
      r.amount > 0 ? signed(r.amount) : null,
      r.amount < 0 ? signed(r.amount) : null,
      `${r.balance < 0 ? '-' : ''}${printed(r.balance, 'thousands')}`,
    ]),
  ];
}

// ---------- SBI ----------

export interface BuildSbi extends BuildStatement {
  /** The day of download and the balance on it, printed in the header. */
  printedOn?: string;
  clearBalance?: number;
  uncleared?: number;
  /** Dates and amounts as real cells instead of text. */
  realCells?: boolean;
}

export function sbiGrid(s: BuildSbi): Grid {
  const { number = '10000009876', holder = HOLDER, realCells = false } = s;
  const rows = running(s);
  const closing = rows.at(-1)?.balance ?? s.opening;
  const side = (minor: number) => (minor < 0 ? 'DR' : 'CR');
  const date = (d: string): GridCell => (realCells ? { date: d } : printedDate(d, 'dd/mm/yyyy'));
  const amount = (minor: number): GridCell =>
    realCells ? numeric(minor) : `${minor < 0 ? '-' : ''}${printed(minor)}`;
  const dashed = (d: string) => printedDate(d, 'dd-mm-yyyy');
  const clear = s.clearBalance ?? closing;
  return [
    [],
    [`Ms. ${holder}\ntester@example.com`, 'State Bank of India  \nTEST BRANCH'],
    [`Date of Statement  :  ${dashed(s.printedOn ?? s.to)}`, 'Branch Code  :  01234'],
    [`Clear Balance  :  ${printed(clear, 'lakhs')}${side(clear)}`, 'Branch Name  :  TEST BRANCH'],
    [
      `Uncleared Amount  :  ${printed(s.uncleared ?? 0)}`,
      'Branch Email ID  :  sbi.01234@sbi.co.in',
    ],
    ['Limit  :  0.00', `Account Number  :  ${number}`],
    ['Monthly Avg Balance  :  0.00', 'IFSC Code  :  SBIN0001234'],
    ['Drawing Power  :  0.00', 'Currency  :  INR'],
    [`Statement From  :  ${dashed(s.from)}  to  ${dashed(s.to)}`],
    ['Date', 'Details', 'Ref No/Cheque No', 'Debit', 'Credit', 'Balance'],
    ...rows.map((r): GridCell[] => [
      date(r.date),
      ` ${r.text}`,
      r.ref ?? null,
      r.amount < 0 ? amount(-r.amount) : null,
      r.amount > 0 ? amount(r.amount) : null,
      amount(r.balance),
    ]),
    [],
    [`Statement Summary : ${dashed(s.from)}  To  ${dashed(s.to)}`],
    [
      'Brought Forward (₹)',
      'Dr Count',
      'Cr Count',
      'Total Debits (₹)',
      'Total Credits (₹)',
      'Closing Balance (₹)',
    ],
    [
      `${printed(s.opening, 'lakhs')}${side(s.opening)}`,
      String(count(rows, -1)),
      String(count(rows, 1)),
      printed(sum(rows, -1), 'lakhs'),
      printed(sum(rows, 1), 'lakhs'),
      `${printed(closing, 'lakhs')}${side(closing)}`,
    ],
    [],
    ['This is a computer generated statement and does not require a signature.'],
  ];
}

// ---------- Files ----------

export type FileFormat = 'xls' | 'xlsx';

/** Days from 1899-12-30, as Excel counts dates. */
const serial = (date: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);

/** Writes sheets as a file. Text stays text, and a `{ date }` cell is a number with a date format. */
export async function workbook(
  grid: Grid | { name: string; grid: Grid }[],
  format: FileFormat,
): Promise<Uint8Array> {
  const { utils, write } = await import('xlsx');
  const book = utils.book_new();
  const isSheets = (g: typeof grid): g is { name: string; grid: Grid }[] =>
    g.length > 0 && !Array.isArray(g[0]);
  for (const { name, grid: cells } of isSheets(grid) ? grid : [{ name: 'Sheet 1', grid }]) {
    const sheet = utils.aoa_to_sheet(
      cells.map((row) =>
        row.map((c) =>
          c !== null && typeof c === 'object'
            ? { t: 'n' as const, v: serial(c.date), z: 'dd/mm/yyyy' }
            : c,
        ),
      ),
    );
    utils.book_append_sheet(book, sheet, name);
  }
  const bytes = write(book, {
    type: 'array',
    bookType: format === 'xls' ? 'biff8' : 'xlsx',
  }) as ArrayBuffer;
  return new Uint8Array(bytes);
}
