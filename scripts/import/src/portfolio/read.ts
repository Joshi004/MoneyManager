/**
 * The portfolio sheet's reader (Phase 7.5): the Summary tab's equity and mutual-fund blocks and
 * every per-stock tab's dated lots → `PortfolioSheet`, the plain input of `buildPortfolioBatch`
 * in packages/core. Numbers leave as decimal text (R13). Headers are checked by name, so a
 * changed layout fails clearly.
 */
import type { PortfolioSheet, SheetLot, SheetTotalRow } from '@mm/core';
import ExcelJS from 'exceljs';
import {
  LayoutError,
  dateText,
  findColumn,
  headerMap,
  headerText,
  norm,
  sheetCell,
  textOf,
} from '../read-xlsx';

const STOCK_HEADERS = {
  symbol: ['Symbol'],
  tab: ['Sheet Name'],
  quantity: ['Quantity'],
  averagePrice: ['Average Price'],
  invested: ['Invested Amount'],
  price: ['Current Price'],
  current: ['Current Amount'],
} as const;

const FUND_HEADERS = {
  symbol: ['Fund Symbol'],
  name: ['Fund Name'],
  units: ['Quantity'],
  averageNav: ['Average NAV'],
  invested: ['Invested Amount'],
  nav: ['Current NAV'],
  current: ['Current Amount'],
} as const;

const LOT_HEADERS = {
  date: ['Date'],
  price: ['Price'],
  action: ['Action'],
  quantity: ['Quantity'],
  amount: ['Amount'],
  notes: ['Notes'],
} as const;

function columns<K extends string>(
  ws: ExcelJS.Worksheet,
  at: number,
  wanted: Record<K, readonly string[]>,
  where: string,
): Record<K, number> {
  const headers = headerMap(ws, at);
  return Object.fromEntries(
    Object.entries<readonly string[]>(wanted).map(([k, names]) => [
      k,
      findColumn(headers, names, where),
    ]),
  ) as Record<K, number>;
}

const isBlank = (cell: ExcelJS.Cell) => headerText(cell).trim() === '';

/** The total row after a block: the first row whose symbol cell is empty. */
function totalRow(
  ws: ExcelJS.Worksheet,
  r: number,
  col: { invested: number; current: number },
  where: string,
): SheetTotalRow | null {
  const row = ws.getRow(r);
  if (row.getCell(col.invested).value === null && row.getCell(col.current).value === null) {
    return null;
  }
  return {
    row: r,
    invested: sheetCell(row.getCell(col.invested), `${where} row ${r}, Invested Amount`),
    current: sheetCell(row.getCell(col.current), `${where} row ${r}, Current Amount`),
  };
}

export async function readPortfolioSheet(file: string): Promise<PortfolioSheet> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const summary = wb.worksheets.find((w) => norm(w.name) === 'summary');
  if (!summary) throw new LayoutError('Portfolio sheet: no "Summary" tab.');

  // Equity block: header in row 1, rows until the first empty Symbol (the total row).
  const sc = columns(summary, 1, STOCK_HEADERS, 'Summary');
  const stocks: PortfolioSheet['stocks'] = [];
  let r = 2;
  for (; r <= summary.rowCount && !isBlank(summary.getRow(r).getCell(sc.symbol)); r++) {
    const row = summary.getRow(r);
    const at = (c: number, name: string) => sheetCell(row.getCell(c), `Summary row ${r}, ${name}`);
    const tab = textOf(row.getCell(sc.tab));
    if (!tab) throw new LayoutError(`Summary row ${r}: no Sheet Name.`);
    stocks.push({
      row: r,
      symbol: headerText(row.getCell(sc.symbol)).trim(),
      tab,
      quantity: at(sc.quantity, 'Quantity'),
      averagePrice: at(sc.averagePrice, 'Average Price'),
      invested: at(sc.invested, 'Invested Amount'),
      price: at(sc.price, 'Current Price'),
      current: at(sc.current, 'Current Amount'),
    });
  }
  const stockTotal = totalRow(summary, r, sc, 'Summary');

  // Mutual-fund block: its own header row ("Fund Symbol"), rows until the first empty symbol.
  let fundHeader = 0;
  summary.eachRow({ includeEmpty: false }, (row, n) => {
    if (!fundHeader && norm(headerText(row.getCell(1))) === 'fund symbol') fundHeader = n;
  });
  if (!fundHeader) throw new LayoutError('Summary: no mutual-fund block ("Fund Symbol" header).');
  const fc = columns(summary, fundHeader, FUND_HEADERS, `Summary row ${fundHeader}`);
  const funds: PortfolioSheet['funds'] = [];
  r = fundHeader + 1;
  for (; r <= summary.rowCount && !isBlank(summary.getRow(r).getCell(fc.symbol)); r++) {
    const row = summary.getRow(r);
    const at = (c: number, name: string) => sheetCell(row.getCell(c), `Summary row ${r}, ${name}`);
    funds.push({
      row: r,
      symbol: headerText(row.getCell(fc.symbol)).trim(),
      name: textOf(row.getCell(fc.name)),
      units: at(fc.units, 'Quantity'),
      averageNav: at(fc.averageNav, 'Average NAV'),
      invested: at(fc.invested, 'Invested Amount'),
      nav: at(fc.nav, 'Current NAV'),
      current: at(fc.current, 'Current Amount'),
    });
  }
  const fundTotal = totalRow(summary, r, fc, 'Summary');

  // Every tab with the lot layout. Only columns under the headers are read, so lots moved
  // aside into other columns (a restructured tab) are ignored.
  const lots: Record<string, SheetLot[]> = {};
  const warnings: string[] = [];
  const wanted = new Set(stocks.map((s) => s.tab.toLowerCase()));
  for (const ws of wb.worksheets) {
    const key = ws.name.toLowerCase();
    if (!wanted.has(key)) continue;
    const { date: _date, ...rest } = LOT_HEADERS;
    const lc = { ...columns(ws, 1, rest, `Tab "${ws.name}"`), date: 0 };
    const dateCol = headerMap(ws, 1).get('date');
    if (dateCol !== undefined) lc.date = dateCol;
    else if (lc.price > 1) {
      // A header typed over by mistake: the dates are still in the column before Price.
      lc.date = lc.price - 1;
      warnings.push(
        `Tab "${ws.name}": the header above the dates isn't "Date" (cell ${ws.getRow(1).getCell(lc.date).address}); that column was read as the dates.`,
      );
    } else throw new LayoutError(`Tab "${ws.name}": no "Date" column in the header row.`);
    const list: SheetLot[] = [];
    ws.eachRow({ includeEmpty: false }, (row, n) => {
      if (n === 1) return;
      const date = row.getCell(lc.date).value;
      const quantity = row.getCell(lc.quantity).value;
      if (date === null && quantity === null) return;
      const where = `Tab "${ws.name}" row ${n}`;
      if (!(date instanceof Date)) throw new LayoutError(`${where}: the Date isn't a date.`);
      list.push({
        row: n,
        date: dateText(date),
        action: textOf(row.getCell(lc.action)),
        price: sheetCell(row.getCell(lc.price), `${where}, Price`),
        quantity: sheetCell(row.getCell(lc.quantity), `${where}, Quantity`),
        amount: sheetCell(row.getCell(lc.amount), `${where}, Amount`),
        note: textOf(row.getCell(lc.notes)),
      });
    });
    lots[key] = list;
  }

  return {
    stocks,
    stockTotal,
    funds,
    fundTotal,
    lots,
    tabs: wb.worksheets.map((w) => w.name),
    warnings,
  };
}
