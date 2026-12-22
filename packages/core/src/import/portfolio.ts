/**
 * The portfolio import (SPEC §6.6, Phase 7.5): the portfolio sheet's held stocks (buy lots from
 * their per-stock tabs) and mutual funds (opening positions) → instruments, folios, trades and
 * prices, verified against the sheet. Pure: it takes plain rows (read by scripts/import) and a
 * hash function for stable ids, and never touches a file or a database.
 *
 * Owner decisions (SPEC v0.11): every held stock's lots are imported; a lot the sheet reset after
 * a split, bonus or demerger is an opening position; a demerger moves the parent's cost at the
 * announced ratio; funds are Direct-Growth schemes by AMFI code, one opening position per sheet
 * row in its folio; closed positions and rows outside the sheet's blocks aren't imported.
 */
import { z } from 'zod';
import {
  EQUITY_SECTORS,
  QUANTITY_SCALE,
  buildPortfolio,
  demergerAdjustments,
  quantityValue,
  type InstrumentInput,
  type InstrumentType,
  type Portfolio,
  type TradeInput,
  type TradeKind,
} from '../investments';
import { DateSchema } from '../schemas';
import type { SheetCell } from './cash-sheet';
import { stableUuidV7, type HashFn } from './ids';
import { decimalToMinor } from './numbers';

// ── Configuration (data/import/portfolio-config.json, git-ignored) ─────────────────────────────

export const PortfolioStockConfigSchema = z.object({
  /** The instrument's name in the app. */
  name: z.string().min(1).max(80),
  sector: z.enum(EQUITY_SECTORS),
  /**
   * Which of the tab's lots are opening positions (history reset after a corporate action):
   * `first` = the earliest lot, `all`, or `none` (every lot is a real buy).
   */
  opening: z.enum(['none', 'first', 'all']).default('none'),
  isin: z.string().optional(),
});

export const PortfolioFundConfigSchema = z.object({
  /** The Summary row this fund is on, and the symbol expected there (checked). */
  row: z.int().positive(),
  symbol: z.string().min(1),
  amfiCode: z.string().regex(/^\d+$/, { message: 'An AMFI scheme code is digits only' }),
  name: z.string().min(1).max(80),
  /** The fund category, e.g. Flexi Cap. */
  category: z.string().min(1).max(40),
  isin: z.string().optional(),
  platform: z.string().min(1).max(40),
  status: z.enum(['active', 'inactive']),
});

export const PortfolioDemergerConfigSchema = z.object({
  /** Sheet symbols, e.g. NSE:ITC → NSE:ITCHOTELS. */
  parent: z.string().min(1),
  child: z.string().min(1),
  recordDate: DateSchema,
  /** The share of the parent's cost that moves to the child, in basis points (13.51% = 1351). */
  costShareBp: z.int().min(1).max(9999),
});

export const PortfolioConfigSchema = z.object({
  /** The workbook's file name inside the config's folder. */
  file: z.string().min(1),
  /** The date the sheet's cached prices are recorded on (the export date). */
  priceDate: DateSchema,
  /** The date of the funds' opening positions (default: priceDate). */
  fundOpeningDate: DateSchema.optional(),
  stockPlatform: z.string().min(1).default('Zerodha'),
  /** Keyed by the Summary's symbol, e.g. "NSE:RELIANCE". Every held stock needs an entry. */
  stocks: z.record(z.string(), PortfolioStockConfigSchema),
  funds: z.array(PortfolioFundConfigSchema).default([]),
  demergers: z.array(PortfolioDemergerConfigSchema).default([]),
});
export type PortfolioConfig = z.infer<typeof PortfolioConfigSchema>;
export type PortfolioConfigInput = z.input<typeof PortfolioConfigSchema>;

// ── Input rows (read from the workbook by scripts/import) ──────────────────────────────────────

/** A Summary row in the equity block. */
export interface SheetStockRow {
  row: number;
  /** e.g. "NSE:NAUKRI". */
  symbol: string;
  /** The per-stock tab it reads (matched case-insensitively, as INDIRECT does). */
  tab: string;
  quantity: SheetCell;
  averagePrice: SheetCell;
  invested: SheetCell;
  price: SheetCell;
  current: SheetCell;
}

/** A Summary row in the mutual-fund block. */
export interface SheetFundRow {
  row: number;
  symbol: string;
  name: string | null;
  units: SheetCell;
  averageNav: SheetCell;
  invested: SheetCell;
  nav: SheetCell;
  current: SheetCell;
}

/** A block's total row (Invested, Current, Net), values and formulas. */
export interface SheetTotalRow {
  row: number;
  invested: SheetCell;
  current: SheetCell;
}

/** A dated row of a per-stock tab. */
export interface SheetLot {
  row: number;
  date: string;
  action: string | null;
  price: SheetCell;
  quantity: SheetCell;
  amount: SheetCell;
  note: string | null;
}

export interface PortfolioSheet {
  stocks: SheetStockRow[];
  stockTotal: SheetTotalRow | null;
  funds: SheetFundRow[];
  fundTotal: SheetTotalRow | null;
  /** Lots by tab name, lower-cased. */
  lots: Record<string, SheetLot[]>;
  /** Every tab name in the workbook. */
  tabs: string[];
  /** Layout oddities the reader worked around (shown in the report). */
  warnings: string[];
}

// ── Output ─────────────────────────────────────────────────────────────────────────────────────

export interface BatchInstrument {
  id: string;
  type: InstrumentType;
  name: string;
  symbol: string | null;
  amfiCode: string | null;
  isin: string | null;
  sector: string | null;
  currency: string;
}

export interface BatchFolio {
  id: string;
  instrumentId: string;
  platform: string;
  status: 'active' | 'inactive';
}

export interface BatchTrade extends TradeInput {
  folioId: string;
  notes: string | null;
}

export interface BatchPrice {
  id: string;
  instrumentId: string;
  date: string;
  price: number;
}

/** One holding as the sheet shows it and as the app calculates it (minor units). */
export interface HoldingCheck {
  instrumentId: string;
  label: string;
  rows: number[];
  type: InstrumentType;
  sheet: { quantity: number; invested: number; current: number };
  app: { quantity: number; invested: number; current: number | null };
  /** Why app and sheet may differ (a listed correction), or null. */
  correction: string | null;
  ok: boolean;
}

export interface TotalCheck {
  block: 'equity' | 'mf';
  /** The sheet's total cells (its own formulas), when it has a total row. */
  sheetTotal: { invested: number; current: number } | null;
  /** The sum of the sheet's rows (what the totals should be). */
  sheetRows: { invested: number; current: number };
  app: { invested: number; current: number };
  /** Rows the total row's formula leaves out (e.g. added below its range). */
  rowsOutsideTotal: number[];
  /** App − sheet rows expected from the listed corrections (the check allows nothing else). */
  correctionInvested: number;
  ok: boolean;
}

export interface PortfolioReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  holdings: HoldingCheck[];
  totals: TotalCheck[];
  corrections: string[];
  /** Tabs not read: closed positions and helper tabs. */
  ignoredTabs: string[];
  /** Lots whose Amount cell differs from quantity × price by more than a paisa. */
  amountDifferences: string[];
  counts: { instruments: number; folios: number; trades: number; prices: number };
}

export interface PortfolioBatch {
  instruments: BatchInstrument[];
  folios: BatchFolio[];
  trades: BatchTrade[];
  prices: BatchPrice[];
  /** The batch valued at the sheet's prices (the same calculation the app uses). */
  portfolio: Portfolio;
  report: PortfolioReport;
}

// ── Build ──────────────────────────────────────────────────────────────────────────────────────

const CURRENCY = 'INR';
/** Rupee tolerance per row (the sheet multiplies floats); totals allow one per row. */
const ROW_TOLERANCE = 100;

const qtyOf = (c: SheetCell, where: string) => {
  if (c.value === null) throw new RangeError(`${where}: the quantity is empty`);
  return decimalToMinor(c.value, 3);
};
const priceOf = (c: SheetCell, where: string) => {
  if (c.value === null) throw new RangeError(`${where}: the price is empty`);
  const p = decimalToMinor(c.value, 4);
  if (p <= 0) throw new RangeError(`${where}: the price isn't positive`);
  return p;
};
const minorOf = (c: SheetCell) => (c.value === null ? 0 : decimalToMinor(c.value, 2));

/** The rows a total formula like `sum(E31:E33)` or `SUM(E1:E25)` covers, or null. */
export function totalFormulaRows(formula: string | null): { from: number; to: number } | null {
  const m = /^\s*=?\s*sum\s*\(\s*\$?[A-Z]+\$?(\d+)\s*:\s*\$?[A-Z]+\$?(\d+)\s*\)\s*$/i.exec(
    formula ?? '',
  );
  return m ? { from: Number(m[1]), to: Number(m[2]) } : null;
}

export function buildPortfolioBatch(
  sheet: PortfolioSheet,
  config: PortfolioConfig,
  hash: HashFn,
): PortfolioBatch {
  const errors: string[] = [];
  const warnings: string[] = [...sheet.warnings];
  const corrections: string[] = [];
  const amountDifferences: string[] = [];
  const id = (key: string, date: string) => stableUuidV7(`portfolio:${key}`, date, hash);

  const instruments: BatchInstrument[] = [];
  const folios: BatchFolio[] = [];
  const trades: BatchTrade[] = [];
  const prices: BatchPrice[] = [];
  const instrumentInputs = new Map<string, InstrumentInput>();
  const folioTrades = new Map<string, TradeInput[]>();
  /** Sheet figures per instrument id, for the holding checks. */
  const sheetFigures = new Map<
    string,
    { label: string; rows: number[]; quantity: number; invested: number; current: number }
  >();
  const correctionOf = new Map<string, string>();
  /** Holdings whose invested amount is corrected: the amount the app must show instead. */
  const expectedInvested = new Map<string, number>();
  /** App − sheet invested per block, from listed corrections (the totals must add up to it). */
  const investedDelta = { equity: 0, mf: 0 };
  const tabsRead = new Set<string>();

  const addInstrument = (i: BatchInstrument, price: number) => {
    instruments.push(i);
    prices.push({
      id: id(`price:${i.id}:${config.priceDate}`, config.priceDate),
      instrumentId: i.id,
      date: config.priceDate,
      price,
    });
    instrumentInputs.set(i.id, {
      instrumentId: i.id,
      type: i.type,
      name: i.name,
      sector: i.sector,
      currency: i.currency,
      price,
      folios: [],
    });
  };
  const addFolio = (f: BatchFolio) => {
    folios.push(f);
    folioTrades.set(f.id, []);
    instrumentInputs.get(f.instrumentId)!.folios = [
      ...instrumentInputs.get(f.instrumentId)!.folios,
      { folioId: f.id, platform: f.platform, status: f.status, trades: [] },
    ];
  };
  const addTrade = (t: BatchTrade) => {
    trades.push(t);
    folioTrades.get(t.folioId)!.push(t);
  };

  // ── Stocks ──
  const demergerChildren = new Set(config.demergers.map((d) => d.child));
  const stockBySymbol = new Map<string, { instrument: BatchInstrument; folio: BatchFolio }>();
  for (const s of sheet.stocks) {
    const where = `Summary row ${s.row} (${s.symbol})`;
    const cfg = config.stocks[s.symbol];
    if (!cfg) {
      errors.push(`${where}: no entry in the config's "stocks" (name and sector).`);
      continue;
    }
    if (!s.symbol.startsWith('NSE:')) {
      errors.push(`${where}: only NSE symbols ("NSE:…") are supported.`);
      continue;
    }
    if (stockBySymbol.has(s.symbol)) {
      errors.push(`${where}: the symbol appears twice in the Summary.`);
      continue;
    }
    let price: number;
    let sheetQty: number;
    try {
      price = priceOf(s.price, `${where}, Current Price`);
      sheetQty = qtyOf(s.quantity, `${where}, Quantity`);
    } catch (e) {
      errors.push((e as Error).message);
      continue;
    }
    const symbol = s.symbol.slice(4);
    const instrument: BatchInstrument = {
      id: id(`instrument:equity:${symbol}`, config.priceDate),
      type: 'equity',
      name: cfg.name,
      symbol,
      amfiCode: null,
      isin: cfg.isin ?? null,
      sector: cfg.sector,
      currency: CURRENCY,
    };
    addInstrument(instrument, price);
    const folio: BatchFolio = {
      id: id(`folio:equity:${symbol}:${config.stockPlatform.toLowerCase()}`, config.priceDate),
      instrumentId: instrument.id,
      platform: config.stockPlatform,
      status: 'active',
    };
    addFolio(folio);
    stockBySymbol.set(s.symbol, { instrument, folio });
    sheetFigures.set(instrument.id, {
      label: `${cfg.name} (${symbol})`,
      rows: [s.row],
      quantity: sheetQty,
      invested: minorOf(s.invested),
      current: minorOf(s.current),
    });

    const tabKey = s.tab.toLowerCase();
    const lots = sheet.lots[tabKey];
    if (!lots) {
      errors.push(`${where}: no tab named "${s.tab}".`);
      continue;
    }
    tabsRead.add(tabKey);
    if (demergerChildren.has(s.symbol)) continue; // its cost comes from the demerger below

    const ordered = [...lots].sort((a, b) => a.date.localeCompare(b.date) || a.row - b.row);
    const perDate = new Map<string, number>();
    ordered.forEach((lot, index) => {
      const lw = `${s.tab} row ${lot.row}`;
      const action = (lot.action ?? '').trim().toLowerCase();
      if (action !== 'buy' && action !== 'sell') {
        errors.push(`${lw}: the Action is "${lot.action ?? ''}", expected Buy or Sell.`);
        return;
      }
      let q: number;
      let p: number;
      try {
        q = Math.abs(qtyOf(lot.quantity, lw));
        if (q === 0 || q % QUANTITY_SCALE !== 0) {
          errors.push(`${lw}: a stock quantity must be a whole number of shares above 0.`);
          return;
        }
        // A Buy at price 0 is a bonus allotment: more shares at the same cost.
        if (
          action === 'buy' &&
          lot.price.value !== null &&
          decimalToMinor(lot.price.value, 4) === 0
        ) {
          const n = (perDate.get(lot.date) ?? 0) + 1;
          perDate.set(lot.date, n);
          addTrade({
            id: id(`lot:${symbol}:${lot.date}:${n}`, lot.date),
            folioId: folio.id,
            date: lot.date,
            kind: 'adjustment',
            adjustmentKind: 'bonus',
            quantity: q,
            price: null,
            amount: 0,
            charges: null,
            notes: lot.note ?? 'Bonus shares (a Buy at price 0 in the portfolio sheet)',
          });
          corrections.push(
            `${s.tab} row ${lot.row}: a Buy at price 0 (${q / QUANTITY_SCALE} shares on ${lot.date}) is read as a bonus allotment: more shares, same cost.`,
          );
          return;
        }
        p = priceOf(lot.price, `${lw}, Price`);
      } catch (e) {
        errors.push((e as Error).message);
        return;
      }
      const amount = quantityValue(q, p, CURRENCY);
      const sheetAmount = Math.abs(minorOf(lot.amount));
      if (lot.amount.value !== null && Math.abs(sheetAmount - amount) > 1) {
        amountDifferences.push(`${lw}: Amount differs from quantity × price.`);
      }
      const n = (perDate.get(lot.date) ?? 0) + 1;
      perDate.set(lot.date, n);
      const kind: TradeKind =
        action === 'sell'
          ? 'sell'
          : cfg.opening === 'all' || (cfg.opening === 'first' && index === 0)
            ? 'opening'
            : 'buy';
      addTrade({
        id: id(`lot:${symbol}:${lot.date}:${n}`, lot.date),
        folioId: folio.id,
        date: lot.date,
        kind,
        adjustmentKind: null,
        quantity: q,
        price: p,
        amount,
        charges: null,
        notes: lot.note,
      });
    });
  }

  // ── Demergers ──
  for (const d of config.demergers) {
    const parent = stockBySymbol.get(d.parent);
    const child = stockBySymbol.get(d.child);
    if (!parent || !child) {
      errors.push(`Demerger ${d.parent} → ${d.child}: both must be held stocks in the Summary.`);
      continue;
    }
    const childSheet = sheetFigures.get(child.instrument.id)!;
    try {
      const adj = demergerAdjustments(
        folioTrades.get(parent.folio.id)!,
        d.recordDate,
        d.costShareBp,
        childSheet.quantity,
      );
      const key = `demerger:${d.parent}:${d.child}:${d.recordDate}`;
      for (const [side, draft, folio] of [
        ['parent', adj.parent, parent.folio],
        ['child', adj.child, child.folio],
      ] as const) {
        addTrade({
          ...draft,
          id: id(`${key}:${side}`, d.recordDate),
          folioId: folio.id,
          price: null,
          charges: null,
          notes: `Demerger ${d.parent} → ${d.child}: ${d.costShareBp / 100}% of the cost`,
        });
      }
      const pct = `${(d.costShareBp / 100).toFixed(2)}%`;
      corrections.push(
        `Demerger ${d.parent} → ${d.child} (record date ${d.recordDate}): ${pct} of the parent's cost moves to the child, replacing the sheet's placeholder cost.`,
      );
      const moved = adj.child.amount;
      const parentSheet = sheetFigures.get(parent.instrument.id)!;
      correctionOf.set(parent.instrument.id, `demerger: ${pct} of the cost moved out`);
      correctionOf.set(child.instrument.id, `demerger: cost from the parent, not the placeholder`);
      expectedInvested.set(parent.instrument.id, parentSheet.invested - moved);
      expectedInvested.set(child.instrument.id, moved);
      // The moved cost stays in equity; only the child's placeholder cost disappears.
      investedDelta.equity -= childSheet.invested;
    } catch (e) {
      errors.push(`Demerger ${d.parent} → ${d.child}: ${(e as Error).message}.`);
    }
  }

  // ── Funds ──
  const fundRows = new Map(sheet.funds.map((f) => [f.row, f]));
  const fundByCode = new Map<string, { instrument: BatchInstrument; nav: number }>();
  const folioByKey = new Map<string, BatchFolio>();
  const openingDate = config.fundOpeningDate ?? config.priceDate;
  const configuredRows = new Set<number>();
  for (const f of config.funds) {
    const where = `Summary row ${f.row} (${f.name})`;
    configuredRows.add(f.row);
    const row = fundRows.get(f.row);
    if (!row) {
      errors.push(`${where}: not a row of the sheet's mutual-fund block.`);
      continue;
    }
    if (row.symbol !== f.symbol) {
      errors.push(`${where}: the sheet has "${row.symbol}" there, the config "${f.symbol}".`);
      continue;
    }
    let units: number;
    let avg: number;
    let nav: number;
    try {
      units = qtyOf(row.units, `${where}, Quantity`);
      avg = priceOf(row.averageNav, `${where}, Average NAV`);
      nav = priceOf(row.nav, `${where}, Current NAV`);
    } catch (e) {
      errors.push((e as Error).message);
      continue;
    }
    let entry = fundByCode.get(f.amfiCode);
    if (!entry) {
      const instrument: BatchInstrument = {
        id: id(`instrument:mf:${f.amfiCode}`, config.priceDate),
        type: 'mf',
        name: f.name,
        symbol: null,
        amfiCode: f.amfiCode,
        isin: f.isin ?? null,
        sector: f.category,
        currency: CURRENCY,
      };
      addInstrument(instrument, nav);
      entry = { instrument, nav };
      fundByCode.set(f.amfiCode, entry);
      sheetFigures.set(instrument.id, {
        label: f.name,
        rows: [],
        quantity: 0,
        invested: 0,
        current: 0,
      });
    } else if (entry.nav !== nav) {
      errors.push(`${where}: its Current NAV differs from another row of the same scheme.`);
      continue;
    }
    const figures = sheetFigures.get(entry.instrument.id)!;
    figures.rows.push(f.row);
    figures.quantity += units;
    figures.invested += minorOf(row.invested);
    figures.current += minorOf(row.current);

    const folioKey = `folio:mf:${f.amfiCode}:${f.platform.toLowerCase()}`;
    let folio = folioByKey.get(folioKey);
    if (!folio) {
      folio = {
        id: id(folioKey, config.priceDate),
        instrumentId: entry.instrument.id,
        platform: f.platform,
        status: f.status,
      };
      addFolio(folio);
      folioByKey.set(folioKey, folio);
    } else if (folio.status !== f.status) {
      errors.push(`${where}: another row of this folio has a different status.`);
      continue;
    }
    const k = folioTrades.get(folio.id)!.length + 1;
    addTrade({
      id: id(`${folioKey}:opening:${k}`, openingDate),
      folioId: folio.id,
      date: openingDate,
      kind: 'opening',
      adjustmentKind: null,
      quantity: units,
      price: avg,
      amount: quantityValue(units, avg, CURRENCY),
      charges: null,
      notes: `Opening position from the portfolio sheet (row ${f.row})`,
    });
  }
  for (const row of sheet.funds) {
    if (!configuredRows.has(row.row)) {
      errors.push(`Summary row ${row.row} (${row.symbol}): a fund row the config doesn't map.`);
    }
  }

  // ── Value at the sheet's prices and verify ──
  for (const input of instrumentInputs.values()) {
    input.folios = input.folios.map((f) => ({ ...f, trades: folioTrades.get(f.folioId)! }));
  }
  const portfolio = buildPortfolio([...instrumentInputs.values()], CURRENCY);
  for (const h of portfolio.holdings) {
    for (const issue of h.position.issues) {
      errors.push(`${h.name}: ${issue.code.replace('_', ' ')} (trade ${issue.tradeId}).`);
    }
  }

  const holdings: HoldingCheck[] = portfolio.holdings.map((h) => {
    const s = sheetFigures.get(h.instrumentId)!;
    const correction = correctionOf.get(h.instrumentId) ?? null;
    const app = {
      quantity: h.position.quantity,
      invested: h.valuation.invested,
      // Only at a real price: an estimate (v0.42) never passes as the sheet's value.
      current: h.priceBasis === 'current' ? h.valuation.currentValue : null,
    };
    const tolerance = ROW_TOLERANCE * s.rows.length;
    const wantInvested = expectedInvested.get(h.instrumentId) ?? s.invested;
    const ok =
      app.quantity === s.quantity &&
      app.current !== null &&
      Math.abs(app.current - s.current) <= tolerance &&
      Math.abs(app.invested - wantInvested) <= tolerance;
    if (!ok) errors.push(`${s.label}: the app's figures don't match the sheet (see the table).`);
    return {
      instrumentId: h.instrumentId,
      label: s.label,
      rows: s.rows,
      type: h.type,
      sheet: { quantity: s.quantity, invested: s.invested, current: s.current },
      app,
      correction,
      ok,
    };
  });

  const totals: TotalCheck[] = (['equity', 'mf'] as const).map((block) => {
    const rows = holdings.filter((h) => h.type === block);
    const sheetRows = {
      invested: rows.reduce((n, h) => n + h.sheet.invested, 0),
      current: rows.reduce((n, h) => n + h.sheet.current, 0),
    };
    const t = portfolio.totals[block];
    const app = { invested: t.invested, current: t.currentValue };
    const totalRow = block === 'equity' ? sheet.stockTotal : sheet.fundTotal;
    const blockRows = (block === 'equity' ? sheet.stocks : sheet.funds).map((r) => r.row);
    let rowsOutsideTotal: number[] = [];
    let sheetTotal: TotalCheck['sheetTotal'] = null;
    if (totalRow) {
      sheetTotal = { invested: minorOf(totalRow.invested), current: minorOf(totalRow.current) };
      const range = totalFormulaRows(totalRow.current.formula);
      if (range) rowsOutsideTotal = blockRows.filter((r) => r < range.from || r > range.to);
      if (rowsOutsideTotal.length) {
        corrections.push(
          `The sheet's ${block === 'mf' ? 'mutual-fund' : 'equity'} total (row ${totalRow.row}, ${totalRow.current.formula}) leaves out row(s) ${rowsOutsideTotal.join(', ')}: the app counts every row.`,
        );
      }
    }
    const correctionInvested = investedDelta[block];
    const tolerance = ROW_TOLERANCE * Math.max(1, rows.length);
    const ok =
      Math.abs(app.current - sheetRows.current) <= tolerance &&
      Math.abs(app.invested - (sheetRows.invested + correctionInvested)) <= tolerance &&
      t.complete;
    if (!ok) errors.push(`The ${block} totals don't match the sheet's rows (see the table).`);
    return { block, sheetTotal, sheetRows, app, rowsOutsideTotal, correctionInvested, ok };
  });

  const ignoredTabs = sheet.tabs.filter(
    (t) => t.toLowerCase() !== 'summary' && !tabsRead.has(t.toLowerCase()),
  );
  for (const symbol of Object.keys(config.stocks)) {
    if (!stockBySymbol.has(symbol)) {
      warnings.push(`The config lists ${symbol}, which isn't a held stock in the Summary.`);
    }
  }

  return {
    instruments,
    folios,
    trades,
    prices,
    portfolio,
    report: {
      ok: errors.length === 0,
      errors,
      warnings,
      holdings,
      totals,
      corrections,
      ignoredTabs,
      amountDifferences,
      counts: {
        instruments: instruments.length,
        folios: folios.length,
        trades: trades.length,
        prices: prices.length,
      },
    },
  };
}
