/**
 * An imported month (SPEC §6.5, Phase 5): the cash sheet's figures as stored at import, its
 * balances, and the spending breakdown computed live from the month's transactions over all
 * accounts. Locking or unlocking such a month never recomputes the figures.
 */
import { applyRate } from './fx';
import type { CategoryTotal } from './schemas';
import { baseMonthSummary, type BaseSummaryTransaction, type SummaryCategory } from './summary';

/** The sheet's figures for one month, base currency minor units. */
export interface ImportedFiguresView {
  totalCash: number;
  fixedIncome: number;
  otherIncome: number;
  income: number;
  /** Counted Expense as the sheet has it. */
  sheetCountedExpense: number;
  extracted: number;
  /** Everything the category breakdown adds up to: Counted + Extracted (+ corrections). */
  countedExpense: number;
  invested: number;
  totalReduction: number;
  deficit: number;
  /**
   * Income − spending − the sheet's savings (SPEC §6.5, v0.10): −Deficit while the month's
   * spending equals the sheet's, and it moves with any later edit to the month's spending.
   */
  unaccountedSpend: number;
  /** The sheet's savings, fixed: ΔTotal Cash + Invested = Income − Counted − Extracted + Deficit. */
  savings: number;
  assetValue: number;
  /** Total Cash + Asset Value. */
  cashAssetEq: number;
  /** The sheet's Passive Income: the change in Asset Value beyond what was invested. */
  marketGain: number;
}

export interface ImportedSnapshotView {
  accountId: string;
  name: string;
  currency: string;
  balance: number;
  /** At the month's stored rate; null for a foreign balance without one. */
  baseBalance: number | null;
}

export interface ImportedMonthView {
  baseCurrency: string;
  /** For a month the sheet skipped: the month its figures are part of. */
  combinedInto: string | null;
  /** The skipped months whose figures and spending are part of this one. */
  combinedFrom: string[];
  /** Null for a combined month. */
  figures: ImportedFiguresView | null;
  snapshots: ImportedSnapshotView[];
  /** Live from the transactions (this month plus `combinedFrom`), all accounts. */
  spendingByCategory: CategoryTotal[];
  /** Expenses − refunds behind the breakdown. */
  spending: number;
}

/** The stored columns of an imported close (null where the sheet had no figure). */
export interface ImportedCloseColumns {
  combinedInto: string | null;
  totalCash: number | null;
  fixedIncome: number | null;
  otherIncome: number | null;
  income: number | null;
  sheetCountedExpense: number | null;
  extracted: number | null;
  countedExpense: number | null;
  invested: number | null;
  totalReduction: number | null;
  deficit: number | null;
  unaccountedSpend: number | null;
  assetValue: number | null;
  marketGain: number | null;
}

export interface ImportedMonthInput {
  month: string;
  baseCurrency: string;
  close: ImportedCloseColumns;
  combinedFrom: readonly string[];
  snapshots: readonly { accountId: string; name: string; currency: string; balance: number }[];
  /** "1 currency = x base", scaled by 10¹⁰, for the month. */
  closingRates: Readonly<Record<string, number>>;
  /** Transactions dated in the month or in `combinedFrom` (others are ignored). */
  transactions: readonly BaseSummaryTransaction[];
  categories: readonly SummaryCategory[];
}

export function importedMonthView(input: ImportedMonthInput): ImportedMonthView {
  const { month, baseCurrency, close } = input;
  const n = (v: number | null) => v ?? 0;
  // The skipped months' spending belongs to this month's figures: count it here.
  const merged = new Set([month, ...input.combinedFrom]);
  const transactions = input.transactions
    .filter((t) => merged.has(t.date.slice(0, 7)))
    .map((t) => ({ ...t, date: `${month}-01` }));
  const { totals } = baseMonthSummary(transactions, input.categories, month, baseCurrency);
  const savings = n(close.income) - n(close.countedExpense) - n(close.unaccountedSpend);

  const figures: ImportedFiguresView | null =
    close.combinedInto !== null || close.totalCash === null
      ? null
      : {
          totalCash: n(close.totalCash),
          fixedIncome: n(close.fixedIncome),
          otherIncome: n(close.otherIncome),
          income: n(close.income),
          sheetCountedExpense: n(close.sheetCountedExpense),
          extracted: n(close.extracted),
          countedExpense: n(close.countedExpense),
          invested: n(close.invested),
          totalReduction: n(close.totalReduction),
          deficit: n(close.deficit),
          unaccountedSpend: n(close.income) - totals.spending - savings,
          savings,
          assetValue: n(close.assetValue),
          cashAssetEq: n(close.totalCash) + n(close.assetValue),
          marketGain: n(close.marketGain),
        };

  const snapshots = input.snapshots
    .map((s) => {
      const rate = input.closingRates[s.currency];
      const baseBalance =
        s.currency === baseCurrency
          ? s.balance
          : rate === undefined
            ? null
            : applyRate(s.balance, s.currency, baseCurrency, rate);
      return { ...s, baseBalance };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    baseCurrency,
    combinedInto: close.combinedInto,
    combinedFrom: [...input.combinedFrom].sort(),
    figures,
    snapshots,
    spendingByCategory: totals.spendingByCategory,
    spending: totals.spending,
  };
}
