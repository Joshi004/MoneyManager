/**
 * Builds the synthetic portfolio fixture (7.5): `portfolio.xlsx` and `portfolio-config.json` in
 * this folder. Every name, symbol, amount and date is invented (R10); dates are in 2019–2020.
 * Run: pnpm --filter @mm/import exec tsx fixtures/make-portfolio-fixture.ts
 *
 * It covers what the real sheet has: a Summary with an equity block and its total row, per-stock
 * tabs read through INDIRECT (one with a different letter case), a sell, lots moved aside into
 * other columns, a demerger with a placeholder-cost child, a lot reset after a split, a Buy at
 * price 0 (bonus), a typed-over "Date" header, a closed-position tab, a fund held in two folios,
 * a fund total whose formula misses a row, and a separate fund record below the block.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PortfolioConfigInput } from '@mm/core';
import ExcelJS from 'exceljs';

const here = dirname(fileURLToPath(import.meta.url));
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const f = (formula: string, result: number) => ({ formula, result });

type Lot = [date: string, price: number, action: string | null, qty: number, note?: string];

/** A per-stock tab: Date | Price | Action | QUANTITY | Amount | … | Notes (column O). */
function stockTab(
  wb: ExcelJS.Workbook,
  name: string,
  lots: Lot[],
  dateHeader: string | number = 'Date',
) {
  const ws = wb.addWorksheet(name);
  const header = ws.getRow(1);
  [dateHeader, 'Price', 'Action', 'QUANTITY', 'Amount'].forEach(
    (h, i) => (header.getCell(i + 1).value = h),
  );
  header.getCell(13).value = 'DIVEDENT';
  header.getCell(15).value = 'Notes';
  lots.forEach(([date, price, action, qty, note], i) => {
    const r = i + 2;
    const row = ws.getRow(r);
    row.getCell(1).value = day(date);
    row.getCell(2).value = price;
    row.getCell(3).value = action;
    row.getCell(4).value = qty;
    row.getCell(5).value = price === 0 ? null : f(`(B${r}*D${r})`, price * qty);
    if (note) row.getCell(15).value = note;
  });
  return ws;
}

const wb = new ExcelJS.Workbook();
const summary = wb.addWorksheet('Summary');
summary.getRow(1).values = [
  'Symbol',
  'Sheet Name',
  'Quantity',
  'Average Price',
  'Invested Amount',
  'Current Price',
  'Current Amount',
  'Net',
  'Asset Type',
  'Sector',
];

// Equity rows: symbol, tab, quantity, average, invested, price, current.
const STOCKS: [string, string, number, number, number, number, number][] = [
  // Average = bought ÷ units bought (the sheet's sumOfPositives formula): 1600 ÷ 15.
  ['NSE:ALPHA', 'Eq_Alpha', 12, 1600 / 15, 12 * (1600 / 15), 130, 1560],
  ['NSE:BETA', 'eq_beta', 40, 50, 2000, 45, 1800], // the tab is "Eq_Beta": INDIRECT ignores case
  ['NSE:GAMMA', 'Eq_Gamma', 20, 128, 2560, 150, 3000],
  ['NSE:BETAHOTEL', 'Eq_BetaHotel', 3, 1, 3, 80, 240],
];
STOCKS.forEach(([symbol, tab, qty, avg, inv, price, cur], i) => {
  const r = i + 2;
  const row = summary.getRow(r);
  row.getCell(1).value = symbol;
  row.getCell(2).value = tab;
  row.getCell(3).value = f(`sum(INDIRECT(B${r}&"!d2:d1000"))`, qty);
  row.getCell(4).value = f(
    `sumOfPositives(INDIRECT(B${r}&"!e2:e1000"))/sumOfPositives(INDIRECT(B${r}&"!d2:d1000"))`,
    avg,
  );
  row.getCell(5).value = f(`(C${r}*D${r})`, inv);
  row.getCell(6).value = f(`IFERROR(GOOGLEFINANCE(A${r},"price"),${price})`, price);
  row.getCell(7).value = f(`(C${r}*F${r})`, cur);
  row.getCell(8).value = f(`(G${r}-E${r})`, cur - inv);
  row.getCell(9).value = 'Equity';
  row.getCell(10).value = 'Whatever';
});
const sum = (k: 4 | 6) => STOCKS.reduce((n, s) => n + s[k], 0);
summary.getRow(6).getCell(5).value = f('sum(E1:E5)', sum(4));
summary.getRow(6).getCell(7).value = f('sum(G2:G5)', sum(6));

// Mutual funds: header row 9, rows 10–12, total row 13 whose formula misses row 12.
summary.getRow(8).getCell(2).value = 'MUTUAL FUND DATA BELOW THIS LEVEL';
const FUND_HEADER = [
  'Fund Symbol',
  'Fund Name',
  'Quantity',
  'Average NAV',
  'Invested Amount',
  'Current NAV',
  'Current Amount',
  'Net',
];
summary.getRow(9).values = FUND_HEADER;
const FUNDS: [string, string, number, number, number][] = [
  ['FUND_ONE_X', 'Fund one', 100.5, 20.25, 25.5],
  ['FUND_TWO_Y', 'Fund two', 50, 10, 12],
  ['FUND_TWO_Y', 'Fund two', 30, 11, 12],
];
FUNDS.forEach(([symbol, name, units, avg, nav], i) => {
  const r = i + 10;
  const row = summary.getRow(r);
  row.getCell(1).value = symbol;
  row.getCell(2).value = name;
  row.getCell(3).value = units;
  row.getCell(4).value = avg;
  row.getCell(5).value = f(`(C${r}*D${r})`, units * avg);
  row.getCell(6).value = f(`IFERROR(GOOGLEFINANCE(A${r},"price"),${nav})`, nav);
  row.getCell(7).value = f(`(C${r}*F${r})`, units * nav);
});
summary.getRow(13).getCell(5).value = f('sum(E10:E11)', 100.5 * 20.25 + 500);
summary.getRow(13).getCell(7).value = f('sum(G10:G11)', 100.5 * 25.5 + 600);
// A separate record below the block (like an index fund kept outside the totals): not read.
summary.getRow(15).values = FUND_HEADER;
summary.getRow(16).values = ['IDX_FUND_Z', 'Index fund', 10, 100, 1000, 110, 1100];

const alpha = stockTab(wb, 'Eq_Alpha', [
  ['2020-02-03', 100, 'Buy', 10],
  ['2020-06-01', 120, 'Buy', 5],
  ['2020-09-01', 150, 'Sell', -3],
]);
// Lots moved aside into columns P… after a restructure: outside the read columns.
alpha.getRow(2).getCell(16).value = day('2019-01-01');
alpha.getRow(2).getCell(19).value = 99;

stockTab(wb, 'Eq_Beta', [
  ['2019-12-02', 50, 'Buy', 20],
  ['2019-12-20', 60, 'Buy', 10],
  ['2020-03-02', 40, 'Buy', 10],
]);
stockTab(
  wb,
  'Eq_Gamma',
  [
    ['2020-04-01', 250, 'Buy', 8, 'Reset after split'],
    ['2020-05-05', 0, 'Buy', 8],
    ['2020-07-01', 140, 'Buy', 4],
  ],
  19.5, // the "Date" header typed over
);
stockTab(wb, 'Eq_BetaHotel', [
  ['2020-02-15', 1, null, 3, 'Allotted in the demerger; 1 is a dummy price'],
]);
stockTab(wb, 'Eq_Closed', [
  ['2019-05-01', 10, 'Buy', 5],
  ['2019-08-01', 12, 'Sell', -5],
]);
wb.addWorksheet('Notes').getCell('A1').value = 'A helper tab';

await wb.xlsx.writeFile(join(here, 'portfolio.xlsx'));

const config: PortfolioConfigInput = {
  file: 'portfolio.xlsx',
  priceDate: '2020-12-31',
  stockPlatform: 'Broker',
  stocks: {
    'NSE:ALPHA': { name: 'Alpha Mills', sector: 'Metals' },
    'NSE:BETA': { name: 'Beta Group', sector: 'Conglomerate' },
    'NSE:GAMMA': { name: 'Gamma Foods', sector: 'FMCG', opening: 'first' },
    'NSE:BETAHOTEL': { name: 'Beta Hotels', sector: 'Hotel' },
  },
  demergers: [
    { parent: 'NSE:BETA', child: 'NSE:BETAHOTEL', recordDate: '2020-01-10', costShareBp: 2000 },
  ],
  funds: [
    {
      row: 10,
      symbol: 'FUND_ONE_X',
      amfiCode: '100001',
      name: 'Fund One',
      category: 'Flexi Cap',
      platform: 'Platform A',
      status: 'active',
    },
    {
      row: 11,
      symbol: 'FUND_TWO_Y',
      amfiCode: '100002',
      name: 'Fund Two',
      category: 'Small Cap',
      platform: 'Old app',
      status: 'inactive',
    },
    {
      row: 12,
      symbol: 'FUND_TWO_Y',
      amfiCode: '100002',
      name: 'Fund Two',
      category: 'Small Cap',
      platform: 'Platform A',
      status: 'active',
    },
  ],
};
writeFileSync(join(here, 'portfolio-config.json'), JSON.stringify(config, null, 2) + '\n');
console.log('Wrote portfolio.xlsx and portfolio-config.json');
