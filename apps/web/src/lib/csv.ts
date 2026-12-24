/**
 * CSV export (SPEC §6.10): UTF-8 with a byte-order mark, CRLF line ends, RFC 4180 quoting, plain
 * decimal amounts, `YYYY-MM-DD` dates. A text cell that starts with =, +, - or @ gets a leading
 * apostrophe so a spreadsheet never runs it as a formula. Amounts are never prefixed.
 */
import {
  formatQuantity,
  scaledToDecimal,
  storedRows,
  toDecimalString,
  type Account,
  type Category,
  type ReportResponse,
  type Transaction,
} from '@mm/core';

/** A number written as-is (amounts, counts); text is guarded against formulas. */
export interface NumberCell {
  number: string;
}
export type Cell = string | NumberCell | null;

export const num = (value: string | number): NumberCell => ({ number: String(value) });
/** Minor units → a plain decimal at the currency's precision. */
export const amount = (minor: number | null, currency: string): Cell =>
  minor === null ? null : num(toDecimalString(minor, currency));

function quote(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function cellText(cell: Cell): string {
  if (cell === null) return '';
  if (typeof cell === 'object') return quote(cell.number);
  const safe = /^[=+\-@]/.test(cell) ? `'${cell}` : cell;
  return quote(safe);
}

/** The whole file: BOM, header row, rows, each line ended with CRLF. */
export function toCsv(header: readonly string[], rows: readonly (readonly Cell[])[]): string {
  const lines = [
    header.map((h) => quote(h)).join(','),
    ...rows.map((r) => r.map(cellText).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** The instrument and folio names the transactions file needs. */
export interface CsvInstrument {
  id: string;
  name: string;
  folios: readonly { id: string; platform: string }[];
}

export const TRANSACTION_COLUMNS = [
  'Date',
  'Type',
  'Account',
  'To account',
  'Amount',
  'Currency',
  'Received amount',
  'Received currency',
  'Original amount',
  'Original currency',
  'Amount in base',
  'Rate',
  'Category',
  'Sub-category',
  'Merchant',
  'Note',
  'Labels',
  'Instrument',
  'Platform',
  'Quantity',
  'Charges',
  'Source',
  'Status',
  'Adjustment',
  'Id',
  'Part of',
] as const;

/**
 * The transactions file. A payment with somebody else's part (SPEC §6.2 *Owed*) is the two rows it
 * is stored as, so sums over the file equal the app's; "Part of" names the payment of the linked one.
 */
export function transactionsCsv(
  txns: readonly Transaction[],
  accounts: readonly Pick<Account, 'id' | 'name' | 'currency'>[],
  categories: readonly Pick<Category, 'id' | 'name' | 'parentId'>[],
  baseCurrency: string,
  /** For an investment's or redemption's holding and a dividend's instrument (SPEC v0.13). */
  instruments: readonly CsvInstrument[] = [],
): string {
  const account = new Map(accounts.map((a) => [a.id, a]));
  const category = new Map(categories.map((c) => [c.id, c]));
  const instrument = new Map(instruments.map((i) => [i.id, i.name]));
  const platform = new Map(instruments.flatMap((i) => i.folios.map((f) => [f.id, f.platform])));
  const rows = txns.flatMap(storedRows).map((t) => {
    const to = t.counterAccountId ? account.get(t.counterAccountId) : undefined;
    const c = t.categoryId ? category.get(t.categoryId) : undefined;
    const parent = c?.parentId ? category.get(c.parentId) : undefined;
    return [
      t.date,
      t.type,
      account.get(t.accountId)?.name ?? t.accountId,
      to?.name ?? null,
      amount(t.amount, t.currency),
      t.currency,
      to && t.counterAmount !== null ? amount(t.counterAmount, to.currency) : null,
      to ? to.currency : null,
      t.originalCurrency ? amount(t.originalAmount, t.originalCurrency) : null,
      t.originalCurrency,
      amount(t.baseAmount ?? (t.currency === baseCurrency ? t.amount : null), baseCurrency),
      t.baseRate === null ? null : num(scaledToDecimal(t.baseRate)),
      parent ? parent.name : (c?.name ?? null),
      parent ? (c?.name ?? null) : null,
      t.merchant,
      t.note,
      t.labels.map((l) => l.name).join('; ') || null,
      t.instrumentId ? (instrument.get(t.instrumentId) ?? t.instrumentId) : null,
      t.folioId ? (platform.get(t.folioId) ?? null) : null,
      t.quantity === null ? null : num(formatQuantity(t.quantity)),
      t.charges === null ? null : amount(t.charges, t.currency),
      t.source,
      t.status,
      t.isAdjustment ? 'yes' : 'no',
      t.id,
      t.partOfId ?? null,
    ] satisfies Cell[];
  });
  return toCsv(TRANSACTION_COLUMNS, rows);
}

export const MONTH_COLUMNS = [
  'Month',
  'Kind',
  'Status',
  'Combined into',
  'Income',
  'Spending',
  'Unaccounted recorded',
  'Unaccounted unexplained',
  'Savings',
  'Savings rate %',
  'Net invested',
  'Total Cash',
  'CashAsset Eq',
  'FX effect',
  'Market gain',
  'Notes',
] as const;

/** Monthly summaries in the report's currency (SPEC §6.10). */
export function monthsCsv(report: Pick<ReportResponse, 'months' | 'currency'>): string {
  const c = report.currency;
  const rows = report.months.map(
    (m) =>
      [
        m.month,
        m.kind,
        m.status,
        m.combinedInto,
        amount(m.income, c),
        amount(m.spending, c),
        amount(m.unaccountedRecorded, c),
        amount(m.unaccountedUnexplained, c),
        amount(m.savings, c),
        m.savingsRateBp === null ? null : num((m.savingsRateBp / 100).toFixed(2)),
        amount(m.netInvested, c),
        amount(m.totalCash, c),
        amount(m.cashAssetEq, c),
        amount(m.fxEffect ?? null, c),
        amount(m.marketGain ?? null, c),
        m.notes,
      ] satisfies Cell[],
  );
  return toCsv(MONTH_COLUMNS, rows);
}
