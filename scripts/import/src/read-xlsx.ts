/**
 * The .xlsx reader (Phase 5): the cash sheet's tab → `CashRow`s and the expense app export →
 * `ExpenseRow`s, the plain inputs of `buildImportBatch` in packages/core. Numbers leave here as
 * the decimal text of the stored value (no float arithmetic, R13); dates as the calendar date the
 * sheet shows. The layout is checked header by header, so a changed export fails clearly.
 */
import {
  FIGURE_KEYS,
  type CashRow,
  type ExpenseRow,
  type FigureKey,
  type SheetCell,
} from '@mm/core';
import ExcelJS from 'exceljs';

export class LayoutError extends Error {}

/** The cash sheet's figure columns (header text, compared trimmed and case-insensitively). */
const FIGURE_HEADERS: Record<FigureKey, readonly string[]> = {
  totalCash: ['Total Cash'],
  fixedIncome: ['Fixed Income'],
  otherIncome: ['Other Income'],
  totalReduction: ['Total Reduction'],
  invested: ['Invested Last Month'],
  extracted: ['Extracted Money'],
  countedExpense: ['Counted Expense'],
  // The sheet spells it "Defict".
  deficit: ['Deficit', 'Defict'],
  assetValue: ['Asset Value'],
  cashAssetEq: ['CashAsset Eq'],
  passiveIncome: ['Passive Income'],
};

const EXPENSE_HEADERS = [
  'Period',
  'Accounts',
  'Category',
  'Subcategory',
  'Note',
  'INR',
  'Income/Expense',
  'Tag',
  'Description',
  'Amount',
  'Currency',
] as const;

export const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** The text of a header cell. */
export function headerText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && 'richText' in v) return v.richText.map((r) => r.text).join('');
  return v === null || v === undefined ? '' : String(v);
}

/** Header text → column number (first occurrence), from row `at` (default 1). */
export function headerMap(ws: ExcelJS.Worksheet, at = 1): Map<string, number> {
  const map = new Map<string, number>();
  ws.getRow(at).eachCell({ includeEmpty: false }, (cell, col) => {
    const key = norm(headerText(cell));
    if (key && !map.has(key)) map.set(key, col);
  });
  return map;
}

export function findColumn(
  headers: Map<string, number>,
  names: readonly string[],
  where: string,
): number {
  for (const n of names) {
    const col = headers.get(norm(n));
    if (col !== undefined) return col;
  }
  throw new LayoutError(`${where}: no "${names[0]}" column in the header row.`);
}

/** A calendar date as the sheet shows it: Excel dates carry no time zone, so read UTC fields. */
export function dateText(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** A number cell's cached value as decimal text; null when empty. */
function numberText(value: unknown, where: string): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new LayoutError(`${where}: not a number.`);
    return String(value);
  }
  if (typeof value === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(value)) return value.trim();
  if (typeof value === 'object' && value && 'error' in value) {
    throw new LayoutError(`${where}: the cell shows an error.`);
  }
  throw new LayoutError(`${where}: expected a number.`);
}

/** A cell's cached value (as decimal text) and its formula, shared formulas translated. */
export function sheetCell(cell: ExcelJS.Cell, where: string): SheetCell {
  const v = cell.value;
  if (v && typeof v === 'object' && ('formula' in v || 'sharedFormula' in v)) {
    return {
      value: numberText((v as { result?: unknown }).result ?? null, where),
      formula: cell.formula ?? null,
    };
  }
  return { value: numberText(v, where), formula: null };
}

export function textOf(cell: ExcelJS.Cell): string | null {
  const t = headerText(cell).trim();
  return t === '' ? null : t;
}

export async function readCashRows(
  file: string,
  tab: string,
  accountColumns: readonly string[],
): Promise<CashRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet(tab);
  if (!ws) throw new LayoutError(`Cash sheet: no "${tab}" tab.`);
  const headers = headerMap(ws);
  const dateCol = findColumn(headers, ['Date'], 'Cash sheet');
  const commentsCol = findColumn(headers, ['Comments'], 'Cash sheet');
  const figureCols = Object.fromEntries(
    FIGURE_KEYS.map((k) => [k, findColumn(headers, FIGURE_HEADERS[k], 'Cash sheet')]),
  ) as Record<FigureKey, number>;
  const balanceCols = accountColumns.map(
    (c) => [c, findColumn(headers, [c], 'Cash sheet')] as const,
  );

  const rows: CashRow[] = [];
  ws.eachRow({ includeEmpty: false }, (row, r) => {
    if (r === 1) return;
    const date = row.getCell(dateCol).value;
    if (!(date instanceof Date)) {
      // Trailing rows without a date (totals, notes) are ignored; anything else in between isn't.
      const hasNumbers = balanceCols.some(([, col]) => typeof row.getCell(col).value === 'number');
      if (hasNumbers) throw new LayoutError(`Cash sheet row ${r}: balances without a date.`);
      return;
    }
    const at = (col: number, name: string) =>
      sheetCell(row.getCell(col), `Cash sheet row ${r}, ${name}`);
    rows.push({
      row: r,
      date: dateText(date),
      balances: Object.fromEntries(balanceCols.map(([name, col]) => [name, at(col, name)])),
      figures: Object.fromEntries(
        FIGURE_KEYS.map((k) => [k, at(figureCols[k], FIGURE_HEADERS[k][0]!)]),
      ) as Record<FigureKey, SheetCell>,
      comments: textOf(row.getCell(commentsCol)),
    });
  });
  for (let i = 1; i < rows.length; i++) {
    if (rows[i]!.date <= rows[i - 1]!.date) {
      throw new LayoutError(`Cash sheet row ${rows[i]!.row}: dates must increase.`);
    }
  }
  return rows;
}

export async function readExpenseRows(file: string): Promise<ExpenseRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  if (!ws) throw new LayoutError('Expense export: no worksheet.');
  const headers = headerMap(ws);
  const col = Object.fromEntries(
    EXPENSE_HEADERS.map((h) => [h, findColumn(headers, [h], 'Expense export')]),
  ) as Record<(typeof EXPENSE_HEADERS)[number], number>;

  const rows: ExpenseRow[] = [];
  ws.eachRow({ includeEmpty: false }, (row, r) => {
    if (r === 1) return;
    const where = `Expense export row ${r}`;
    const period = row.getCell(col.Period).value;
    if (!(period instanceof Date)) throw new LayoutError(`${where}: the Period isn't a date.`);
    const inr = numberText(row.getCell(col.INR).value, `${where}, INR`);
    const amount = numberText(row.getCell(col.Amount).value, `${where}, Amount`);
    if (inr === null || amount === null) throw new LayoutError(`${where}: an amount is missing.`);
    rows.push({
      row: r,
      date: dateText(period),
      account: textOf(row.getCell(col.Accounts)) ?? '',
      category: textOf(row.getCell(col.Category)),
      note: textOf(row.getCell(col.Note)),
      description: textOf(row.getCell(col.Description)),
      inr,
      type: textOf(row.getCell(col['Income/Expense'])) ?? '',
      amount,
      currency: textOf(row.getCell(col.Currency)) ?? '',
    });
  });
  return rows;
}
