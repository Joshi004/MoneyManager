/**
 * One history import (SPEC §6.5): the cash sheet's months and the expense app's rows → every
 * record to write, with stable ids, plus the verification report. Pure; the import script reads
 * the files, writes the SQL and applies it.
 */
import { GIFTS_ID, OTHER_ID, PROPERTY_ID, STARTER_CATEGORIES } from '../categories';
import { lastDayOfMonth } from '../dates';
import type { AccountType } from '../schemas';
import { readCashSheet, type CashRow, type FigureCheck, type SheetFigures } from './cash-sheet';
import type { ImportConfig } from './config';
import { mapExpenses, type ExpenseRow } from './expenses';
import { stableUuidV7, type HashFn } from './ids';
import { decimalToMinor } from './numbers';

/** What an imported month stores (SPEC §6.4 legacy figures, minor units of the base currency). */
export interface ImportedFigures {
  totalCash: number;
  /** Fixed + Other Income. */
  income: number;
  /** Counted Expense + Extracted Money (+ Property corrections): the category breakdown's total. */
  countedExpense: number;
  netInvested: number;
  /** −Deficit (SPEC §6.5). */
  unaccountedSpend: number;
  totalReduction: number;
  deficit: number;
  assetValue: number;
  cashAssetEq: number;
  fixedIncome: number;
  otherIncome: number;
  invested: number;
  extracted: number;
  /** Counted Expense as the sheet has it. */
  sheetCountedExpense: number;
  /** The sheet's Passive Income (market gain). */
  marketGain: number;
}

export interface BatchAccount {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  openingDate: string;
  status: 'active' | 'closed';
  closedOn: string | null;
  hideBalance: boolean;
}

export interface BatchClose {
  id: string;
  month: string;
  /** For a skipped month: the month it's combined into (no figures of its own). */
  combinedInto: string | null;
  figures: ImportedFigures | null;
  notes: string | null;
}

export interface BatchTransaction {
  id: string;
  date: string;
  type: 'expense' | 'refund';
  accountId: string;
  /** The account's currency (the base). */
  currency: string;
  amount: number;
  originalAmount: number | null;
  originalCurrency: string | null;
  baseAmount: number;
  categoryId: string;
  note: string | null;
  /** An import adjustment (Extracted Money, the non-itemised rest, a correction). */
  isAdjustment: boolean;
}

export interface ImportBatch {
  accounts: BatchAccount[];
  snapshots: { id: string; month: string; accountId: string; balance: number }[];
  closes: BatchClose[];
  monthRates: {
    id: string;
    month: string;
    currency: string;
    closingRate: number;
    rateDate: string;
  }[];
  labels: { id: string; name: string }[];
  transactions: BatchTransaction[];
  transactionLabels: { id: string; transactionId: string; labelId: string }[];
  report: ImportReport;
}

export interface CorrectionReport {
  kind: 'addProperty' | 'unitemisedToProperty';
  amount: number;
  note: string | null;
  /** Counted Expense and Deficit before and after (addProperty changes them; the other doesn't). */
  before: { countedExpense: number; deficit: number };
  after: { countedExpense: number; deficit: number };
}

export interface MonthReport {
  month: string;
  row: number;
  combinedFrom: string | null;
  checks: FigureCheck[];
  passiveIncomeEdited: boolean;
  corrections: CorrectionReport[];
  /** Σ expenses − refunds of the month's imported rows vs Counted Expense + Extracted (+ corrections). */
  categories: { expected: number; actual: number; ok: boolean };
  itemised: number;
  adjustments: number;
}

export interface ImportReport {
  ok: boolean;
  errors: string[];
  firstMonth: string | null;
  lastMonth: string | null;
  months: MonthReport[];
  combined: { month: string; into: string }[];
  summary: {
    months: number;
    combinedMonths: number;
    accounts: number;
    expenses: number;
    refunds: number;
    adjustments: number;
    corrections: number;
    passiveIncomeEdited: number;
    mismatches: number;
    skipped: { balanceCorrections: number; zero: number; before: number; after: number };
    byCategory: { name: string; count: number; amount: number }[];
    byCurrency: { currency: string; count: number }[];
    byLabel: { name: string; count: number; amount: number }[];
    unmapped: { category: string; count: number }[];
  };
}

const categoryName = (id: string) => {
  const c = STARTER_CATEGORIES.find((x) => x.id === id);
  const parent = c?.parentId ? STARTER_CATEGORIES.find((x) => x.id === c.parentId) : undefined;
  return parent ? `${parent.name} > ${c!.name}` : (c?.name ?? id);
};

export function buildImportBatch(
  cashRows: readonly CashRow[],
  expenseRows: readonly ExpenseRow[],
  config: ImportConfig,
  hash: HashFn,
): ImportBatch {
  const base = config.baseCurrency;
  const id = (key: string, date: string) => stableUuidV7(`history:${key}`, date, hash);
  const sheet = readCashSheet(cashRows, config);
  const errors = [...sheet.errors];
  const imported = new Set(sheet.months.map((m) => m.month));
  const exp = mapExpenses(expenseRows, config, imported, sheet.combined);
  errors.push(...exp.errors);

  const sortedMonths = [...imported].sort();
  const firstMonth = sortedMonths[0] ?? null;
  const lastMonth = sortedMonths[sortedMonths.length - 1] ?? null;

  // Accounts from the sheet's columns, opening on their first non-zero month (balance 0).
  const accounts: BatchAccount[] = sheet.accounts.map((a) => ({
    id: id(`account:${a.column}`, `${a.firstMonth}-01`),
    name: a.name,
    type: a.type,
    currency: a.currency,
    openingDate: `${a.firstMonth}-01`,
    status: 'active',
    closedOn: null,
    hideBalance: false,
  }));
  const accountByColumn = new Map(sheet.accounts.map((a, i) => [a.column, accounts[i]!]));
  const snapshots = sheet.snapshots.map((s) => ({
    id: id(`snapshot:${s.month}:${s.column}`, `${s.month}-01`),
    month: s.month,
    accountId: accountByColumn.get(s.column)!.id,
    balance: s.balance,
  }));
  const monthRates = sheet.rates.map((r) => ({
    id: id(`rate:${r.month}:${r.currency}`, `${r.month}-01`),
    month: r.month,
    currency: r.currency,
    closingRate: r.rate,
    rateDate: lastDayOfMonth(r.month),
  }));

  // "Imported expenses": one closed `other` account whose balance has no meaning (SPEC §6.5).
  const expenseAccount: BatchAccount | null = firstMonth
    ? {
        id: id('account:imported-expenses', `${firstMonth}-01`),
        name: config.expenses.accountName,
        type: 'other',
        currency: base,
        openingDate: `${firstMonth}-01`,
        status: 'closed',
        closedOn: lastDayOfMonth(lastMonth!),
        hideBalance: true,
      }
    : null;
  if (expenseAccount) accounts.push(expenseAccount);

  // Labels from trip ledgers (case-insensitively unique).
  const labels = new Map<string, { id: string; name: string }>();
  for (const e of exp.expenses) {
    if (e.label && !labels.has(e.label.toLowerCase())) {
      labels.set(e.label.toLowerCase(), {
        id: id(`label:${e.label.toLowerCase()}`, e.date),
        name: e.label,
      });
    }
  }

  // Itemised rows, with stable ids from their content (identical rows numbered in order).
  const transactions: BatchTransaction[] = [];
  const transactionLabels: ImportBatch['transactionLabels'] = [];
  /** The imported month each transaction counts in. */
  const monthOfTxn = new Map<string, string>();
  const signed = (t: BatchTransaction) => (t.type === 'expense' ? t.baseAmount : -t.baseAmount);
  const seen = new Map<string, number>();
  for (const e of exp.expenses) {
    const content = [
      e.date,
      e.type,
      e.baseAmount,
      e.original?.amount ?? '',
      e.original?.currency ?? '',
      e.sourceCategory,
      e.note ?? '',
      e.label ?? '',
    ].join('|');
    const n = (seen.get(content) ?? 0) + 1;
    seen.set(content, n);
    const txn: BatchTransaction = {
      id: id(`txn:${content}#${n}`, e.date),
      date: e.date,
      type: e.type,
      accountId: expenseAccount!.id,
      currency: base,
      amount: e.baseAmount,
      originalAmount: e.original?.amount ?? null,
      originalCurrency: e.original?.currency ?? null,
      baseAmount: e.baseAmount,
      categoryId: e.categoryId,
      note: e.note,
      isAdjustment: false,
    };
    transactions.push(txn);
    monthOfTxn.set(txn.id, e.month);
    if (e.label) {
      const label = labels.get(e.label.toLowerCase())!;
      transactionLabels.push({
        id: id(`tl:${txn.id}:${label.id}`, e.date),
        transactionId: txn.id,
        labelId: label.id,
      });
    }
  }

  // Corrections, checked against the imported months.
  const corrections = new Map<string, typeof config.corrections>();
  for (const c of config.corrections) {
    if (!imported.has(c.month)) {
      errors.push(`Correction for ${c.month}: not an imported month.`);
      continue;
    }
    corrections.set(c.month, [...(corrections.get(c.month) ?? []), c]);
  }

  // Per month: adjustments so the categories add up to the sheet, then the figures to store.
  const closes: BatchClose[] = [];
  const months: MonthReport[] = [];
  const adjust = (
    month: string,
    key: string,
    type: 'expense' | 'refund',
    amount: number,
    categoryId: string,
    note: string,
  ) => {
    const date = lastDayOfMonth(month);
    transactions.push({
      id: id(`adj:${month}:${key}`, date),
      date,
      type,
      accountId: expenseAccount!.id,
      currency: base,
      amount,
      originalAmount: null,
      originalCurrency: null,
      baseAmount: amount,
      categoryId,
      note,
      isAdjustment: true,
    });
  };
  for (const m of sheet.months) {
    const f: SheetFigures = m.figures;
    const rows = exp.expenses.filter((e) => e.month === m.month);
    const itemised = rows.reduce(
      (s, e) => s + (e.type === 'expense' ? e.baseAmount : -e.baseAmount),
      0,
    );
    const before = transactions.length;
    const monthCorrections = corrections.get(m.month) ?? [];
    const toProperty = monthCorrections.some((c) => c.kind === 'unitemisedToProperty');
    const correctionReports: CorrectionReport[] = [];
    let added = 0;

    if (f.extracted < 0) errors.push(`${m.month}: Extracted Money is negative.`);
    else if (f.extracted > 0)
      adjust(
        m.month,
        'extracted',
        'expense',
        f.extracted,
        GIFTS_ID,
        'Extracted Money (cash sheet)',
      );
    const rest = f.countedExpense - itemised;
    if (rest > 0) {
      adjust(
        m.month,
        'unitemised',
        'expense',
        rest,
        toProperty ? PROPERTY_ID : OTHER_ID,
        rows.length
          ? 'Counted Expense not itemised in the expense app (cash sheet)'
          : 'Counted Expense (cash sheet)',
      );
    } else if (rest < 0) {
      if (toProperty) errors.push(`${m.month}: nothing un-itemised to move to Property.`);
      adjust(
        m.month,
        'unitemised',
        'refund',
        -rest,
        OTHER_ID,
        'Expense app total above Counted Expense (cash sheet)',
      );
    }
    const counted0 = f.countedExpense + f.extracted;
    monthCorrections.forEach((c, i) => {
      if (c.kind === 'addProperty') {
        const amount = decimalToMinor(c.amount);
        const beforeFig = { countedExpense: counted0 + added, deficit: f.deficit + added };
        added += amount;
        adjust(
          m.month,
          `property:${i}`,
          'expense',
          amount,
          PROPERTY_ID,
          c.note ?? 'Property (correction)',
        );
        correctionReports.push({
          kind: c.kind,
          amount,
          note: c.note ?? null,
          before: beforeFig,
          after: { countedExpense: counted0 + added, deficit: f.deficit + added },
        });
      } else {
        const same = { countedExpense: counted0 + added, deficit: f.deficit + added };
        correctionReports.push({
          kind: c.kind,
          amount: Math.max(rest, 0),
          note: c.note ?? null,
          before: same,
          after: same,
        });
      }
    });

    const adjustments = transactions.length - before;
    for (const t of transactions.slice(before)) monthOfTxn.set(t.id, m.month);
    const expected = counted0 + added;
    const deficit = f.deficit + added;
    closes.push({
      id: id(`close:${m.month}`, `${m.month}-01`),
      month: m.month,
      combinedInto: null,
      notes: m.notes,
      figures: {
        totalCash: f.totalCash,
        income: f.fixedIncome + f.otherIncome,
        countedExpense: expected,
        netInvested: f.invested,
        unaccountedSpend: -deficit || 0,
        totalReduction: f.totalReduction,
        deficit,
        assetValue: f.assetValue,
        cashAssetEq: f.cashAssetEq,
        fixedIncome: f.fixedIncome,
        otherIncome: f.otherIncome,
        invested: f.invested,
        extracted: f.extracted,
        sheetCountedExpense: f.countedExpense,
        marketGain: f.passiveIncome,
      },
    });
    months.push({
      month: m.month,
      row: m.row,
      combinedFrom: m.combinedFrom,
      checks: m.checks,
      passiveIncomeEdited: m.passiveIncomeEdited,
      corrections: correctionReports,
      categories: { expected, actual: 0, ok: false },
      itemised: rows.length,
      adjustments,
    });
  }
  // The category check, from the final rows: each month's expenses − refunds.
  const totals = new Map<string, number>();
  for (const t of transactions) {
    const month = monthOfTxn.get(t.id);
    if (month) totals.set(month, (totals.get(month) ?? 0) + signed(t));
  }
  for (const r of months) {
    r.categories.actual = totals.get(r.month) ?? 0;
    r.categories.ok = r.categories.actual === r.categories.expected;
  }
  for (const [month, into] of sheet.combined) {
    closes.push({
      id: id(`close:${month}`, `${month}-01`),
      month,
      combinedInto: into,
      figures: null,
      notes: null,
    });
  }
  closes.sort((a, b) => a.month.localeCompare(b.month));

  // Summary.
  const tally = <K extends string>(items: Iterable<[K, number]>) => {
    const m = new Map<K, { count: number; amount: number }>();
    for (const [k, amount] of items) {
      const v = m.get(k) ?? { count: 0, amount: 0 };
      m.set(k, { count: v.count + 1, amount: v.amount + amount });
    }
    return m;
  };
  const byCategory = tally(
    transactions.map((t) => [categoryName(t.categoryId), signed(t)] as [string, number]),
  );
  const byCurrency = tally(
    exp.expenses.map((e) => [e.original?.currency ?? base, 0] as [string, number]),
  );
  const byLabel = tally(
    exp.expenses
      .filter((e) => e.label)
      .map(
        (e) => [e.label!, e.type === 'expense' ? e.baseAmount : -e.baseAmount] as [string, number],
      ),
  );
  const mismatches = months.filter((m) => m.checks.some((c) => !c.ok) || !m.categories.ok).length;
  const report: ImportReport = {
    ok: errors.length === 0 && mismatches === 0,
    errors,
    firstMonth,
    lastMonth,
    months,
    combined: [...sheet.combined]
      .map(([month, into]) => ({ month, into }))
      .sort((a, b) => a.month.localeCompare(b.month)),
    summary: {
      months: sheet.months.length,
      combinedMonths: sheet.combined.size,
      accounts: accounts.length,
      expenses: exp.expenses.filter((e) => e.type === 'expense').length,
      refunds: exp.expenses.filter((e) => e.type === 'refund').length,
      adjustments: transactions.filter((t) => t.isAdjustment).length,
      corrections: config.corrections.length,
      passiveIncomeEdited: months.filter((m) => m.passiveIncomeEdited).length,
      mismatches,
      skipped: exp.skipped,
      byCategory: [...byCategory]
        .map(([name, v]) => ({ name, ...v }))
        .sort((a, b) => b.amount - a.amount),
      byCurrency: [...byCurrency]
        .map(([currency, v]) => ({ currency, count: v.count }))
        .sort((a, b) => b.count - a.count),
      byLabel: [...byLabel]
        .map(([name, v]) => ({ name, ...v }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      unmapped: [...exp.unmapped]
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count),
    },
  };
  return {
    accounts,
    snapshots,
    closes,
    monthRates,
    labels: [...labels.values()],
    transactions,
    transactionLabels,
    report,
  };
}
