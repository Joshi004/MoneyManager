/**
 * Cash sheet → imported months (SPEC §6.5). Pure: the reader in `scripts/import` turns the
 * workbook into `CashRow`s (cached values as decimal text, plus formulas); this decides which
 * month each row describes, the accounts and their snapshots, the owner's AED rates, the sheet's
 * figures, and checks every figure against a recomputation (±₹1).
 */
import { addMonths, monthOf } from '../dates';
import { applyRate } from '../fx';
import type { AccountType } from '../schemas';
import type { ImportConfig } from './config';
import { decimalToMinor, parseAmountTimesRate } from './numbers';

export interface SheetCell {
  /** The cached value as decimal text (`String(number)`), or null when empty. */
  value: string | null;
  /** The formula without `=`, or null. */
  formula: string | null;
}

export const FIGURE_KEYS = [
  'totalCash',
  'fixedIncome',
  'otherIncome',
  'totalReduction',
  'invested',
  'extracted',
  'countedExpense',
  'deficit',
  'assetValue',
  'cashAssetEq',
  'passiveIncome',
] as const;
export type FigureKey = (typeof FIGURE_KEYS)[number];

export interface CashRow {
  /** The worksheet row number, for messages. */
  row: number;
  /** The row's date, `YYYY-MM-DD`. */
  date: string;
  /** Balance cells by column header. */
  balances: Readonly<Record<string, SheetCell>>;
  figures: Readonly<Record<FigureKey, SheetCell>>;
  comments: string | null;
}

/** The sheet's figures for a month, in minor units of the base currency. */
export type SheetFigures = Record<FigureKey, number>;

export interface SheetAccount {
  column: string;
  name: string;
  type: AccountType;
  currency: string;
  /** The first month with a non-zero balance; the account opens on its 1st. */
  firstMonth: string;
}

export interface SheetSnapshot {
  month: string;
  column: string;
  /** In the account's currency. */
  balance: number;
}

export interface SheetRate {
  month: string;
  currency: string;
  /** "1 currency = x base" × 10¹⁰, from the cell's formula. */
  rate: number;
}

export interface FigureCheck {
  figure: 'totalCash' | 'totalReduction' | 'deficit' | 'cashAssetEq' | 'passiveIncome';
  sheet: number;
  recomputed: number;
  ok: boolean;
}

export interface SheetMonth {
  month: string;
  row: number;
  /** The sheet row's date (early in the next month). */
  date: string;
  figures: SheetFigures;
  notes: string | null;
  /** A month skipped in the sheet, whose figures this row includes. */
  combinedFrom: string | null;
  checks: FigureCheck[];
  /** The Passive Income cell isn't the sheet's usual formula (edited by hand). */
  passiveIncomeEdited: boolean;
}

export interface CashSheetResult {
  /** The starting point: the first row's month (its balances open the first imported month). */
  startMonth: string;
  months: SheetMonth[];
  /** Skipped or placeholder month → the month it is combined into. */
  combined: Map<string, string>;
  accounts: SheetAccount[];
  snapshots: SheetSnapshot[];
  rates: SheetRate[];
  errors: string[];
}

/** Allowed difference between a sheet figure and its recomputation: ₹1. */
export const FIGURE_TOLERANCE = 100;

/** The latest day of the month a row may be dated and still describe the previous month. */
const LATEST_CLOSE_DAY = 15;

const monthsBetween = (a: string, b: string) =>
  (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5)) - Number(a.slice(5));

/** `Q12-Q11-M12`: Passive Income = Asset Value − previous Asset Value − Invested. */
const PASSIVE_FORMULA = /^\(?\$?Q\$?(\d+)-\$?Q\$?(\d+)-\$?M\$?(\d+)\)?$/i;

function isUsualPassiveFormula(formula: string | null, row: number): boolean {
  if (!formula) return false;
  const m = PASSIVE_FORMULA.exec(formula.replace(/\s+/g, ''));
  return !!m && Number(m[1]) === row && Number(m[2]) === row - 1 && Number(m[3]) === row;
}

const minorOf = (cell: SheetCell | undefined, base: string): number =>
  cell?.value == null || cell.value === '' ? 0 : decimalToMinor(cell.value, digitsFor(base));

/** Minor-unit digits of the currencies the sheet uses (INR, AED, USD: 2). */
const digitsFor = (_currency: string) => 2;

export function readCashSheet(rows: readonly CashRow[], config: ImportConfig): CashSheetResult {
  const base = config.baseCurrency;
  const errors: string[] = [];
  const placeholders = new Set(config.cashSheet.placeholderMonths);
  const last = config.cashSheet.lastMonth;

  // 1. Which month each row describes: a row dated early in M+1 holds M's closing balances.
  const dated = rows
    .map((r) => ({ r, month: addMonths(monthOf(r.date), -1) }))
    .filter(({ month }) => !last || month <= last);
  for (const { r } of dated) {
    if (Number(r.date.slice(8)) > LATEST_CLOSE_DAY) {
      errors.push(
        `Row ${r.row}: dated after the ${LATEST_CLOSE_DAY}th, so it isn't a month's close.`,
      );
    }
  }
  if (dated.length < 2) {
    errors.push('The cash sheet needs a starting row and at least one month.');
    return emptyResult(errors);
  }
  const startMonth = dated[0]!.month;
  const combined = new Map<string, string>();
  for (let i = 1; i < dated.length; i++) {
    const gap = monthsBetween(dated[i - 1]!.month, dated[i]!.month);
    if (gap === 2) combined.set(addMonths(dated[i]!.month, -1), dated[i]!.month);
    else if (gap !== 1) {
      errors.push(
        `Row ${dated[i]!.r.row}: ${gap === 0 ? 'describes the same month as the row before' : `follows a gap of ${gap - 1} months`}.`,
      );
    }
  }
  // A placeholder row repeats the previous balances: its month is combined with the next one.
  for (let i = 1; i < dated.length; i++) {
    const { month } = dated[i]!;
    if (!placeholders.has(month)) continue;
    const next = dated[i + 1];
    if (!next)
      errors.push(`Placeholder month ${month} is the last row: nothing to combine it with.`);
    else combined.set(month, next.month);
  }
  for (const p of placeholders) {
    if (!dated.some((d) => d.month === p)) errors.push(`Placeholder month ${p} has no row.`);
  }

  // 2. Columns → accounts, snapshots and the owner's rates.
  const accounts: SheetAccount[] = [];
  const snapshots: SheetSnapshot[] = [];
  const rates = new Map<string, SheetRate>();
  /** Each row's balances in the base currency, for the Total Cash check. */
  const baseTotals = new Map<number, number>();
  for (const acc of config.cashSheet.accounts) {
    const foreign = acc.currency !== base;
    const values: { month: string; row: number; balance: number; baseValue: number }[] = [];
    for (const { r, month } of dated) {
      const cell = r.balances[acc.column];
      if (cell === undefined) {
        errors.push(`Row ${r.row}: no "${acc.column}" column.`);
        continue;
      }
      let balance: number;
      let baseValue: number;
      if (!foreign) {
        balance = baseValue = minorOf(cell, base);
      } else {
        const cached = minorOf(cell, base);
        const parsed = cell.formula
          ? parseAmountTimesRate(cell.formula, digitsFor(acc.currency))
          : null;
        if (parsed) {
          balance = parsed.amount;
          baseValue = applyRate(parsed.amount, acc.currency, base, parsed.rate);
          if (!placeholders.has(month)) {
            rates.set(`${month}:${acc.currency}`, {
              month,
              currency: acc.currency,
              rate: parsed.rate,
            });
          }
        } else if (cached === 0 && !cell.formula) {
          balance = baseValue = 0;
        } else {
          errors.push(
            `Row ${r.row}: ${acc.column} must be 0 or written as =<${acc.currency} amount>*<rate>.`,
          );
          continue;
        }
      }
      values.push({ month, row: r.row, balance, baseValue });
      baseTotals.set(r.row, (baseTotals.get(r.row) ?? 0) + baseValue);
    }
    const first = values.find((v) => v.balance !== 0);
    if (!first) continue; // Never used: no account.
    accounts.push({ ...acc, firstMonth: first.month });
    for (const v of values) {
      if (v.month < first.month || placeholders.has(v.month)) continue;
      snapshots.push({ month: v.month, column: acc.column, balance: v.balance });
    }
  }

  // 3. Each month's figures, checked against the previous row (as the sheet's formulas are).
  const months: SheetMonth[] = [];
  const figuresOf = (r: CashRow): SheetFigures =>
    Object.fromEntries(FIGURE_KEYS.map((k) => [k, minorOf(r.figures[k], base)])) as SheetFigures;
  const combinedFrom = new Map([...combined].map(([from, into]) => [into, from]));
  for (let i = 1; i < dated.length; i++) {
    const { r, month } = dated[i]!;
    if (placeholders.has(month)) continue;
    const f = figuresOf(r);
    const prev = figuresOf(dated[i - 1]!.r);
    const check = (figure: FigureCheck['figure'], recomputed: number): FigureCheck => ({
      figure,
      sheet: f[figure],
      recomputed,
      ok: Math.abs(f[figure] - recomputed) <= FIGURE_TOLERANCE,
    });
    const checks = [
      check('totalCash', baseTotals.get(r.row) ?? 0),
      check('totalReduction', prev.totalCash + f.fixedIncome + f.otherIncome - f.totalCash),
      check('deficit', f.invested + f.extracted + f.countedExpense - f.totalReduction),
      check('cashAssetEq', f.totalCash + f.assetValue),
      check('passiveIncome', f.assetValue - prev.assetValue - f.invested),
    ];
    // A Passive Income cell edited by hand is listed, not a mismatch (SPEC §6.4).
    const passive = checks[4]!;
    const passiveIncomeEdited =
      !passive.ok && !isUsualPassiveFormula(r.figures.passiveIncome.formula, r.row);
    if (passiveIncomeEdited) passive.ok = true;
    months.push({
      month,
      row: r.row,
      date: r.date,
      figures: f,
      notes: r.comments?.trim() || null,
      combinedFrom: combinedFrom.get(month) ?? null,
      checks,
      passiveIncomeEdited,
    });
  }
  return {
    startMonth,
    months,
    combined,
    accounts,
    snapshots,
    rates: [...rates.values()],
    errors,
  };
}

function emptyResult(errors: string[]): CashSheetResult {
  return {
    startMonth: '',
    months: [],
    combined: new Map(),
    accounts: [],
    snapshots: [],
    rates: [],
    errors,
  };
}
