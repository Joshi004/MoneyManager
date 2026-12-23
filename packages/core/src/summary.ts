import { countsTowardBalance } from './balance';
import { VALUE_CHANGE_ID } from './categories';
import { ownAmount } from './owed';
import type { Category, CategoryTotal, CurrencyTotals, Transaction, TxnType } from './schemas';

export type SummaryTransaction = Pick<
  Transaction,
  'type' | 'status' | 'date' | 'currency' | 'amount' | 'categoryId'
> & { deletedAt: string | null };

export type SummaryCategory = Pick<Category, 'id' | 'name' | 'parentId'>;

/** Expenses, refunds and income: the types that are spending or income (SPEC §6.2). */
export function isSpendingOrIncome(type: TxnType): boolean {
  return type === 'expense' || type === 'refund' || type === 'income';
}

/**
 * One month's figures, kept separate per currency (no conversion before Phase 3):
 * income, spending = expenses − refunds, and both broken down by top-level category.
 * Transfers (including card payments and lending), investments and redemptions never count as
 * spending or income.
 */
export function monthSummary(
  transactions: readonly SummaryTransaction[],
  categories: readonly SummaryCategory[],
  month: string,
): CurrencyTotals[] {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const topLevel = (categoryId: string | null): SummaryCategory | undefined => {
    let category = categoryId ? categoryById.get(categoryId) : undefined;
    // Two levels only, but walk up defensively.
    for (let i = 0; category?.parentId && i < 5; i++) {
      category = categoryById.get(category.parentId) ?? category;
      if (!category.parentId) break;
    }
    return category;
  };

  interface Acc {
    totals: CurrencyTotals;
    spending: Map<string | null, number>;
    income: Map<string | null, number>;
  }
  const byCurrency = new Map<string, Acc>();
  const accFor = (currency: string): Acc => {
    let acc = byCurrency.get(currency);
    if (!acc) {
      acc = {
        totals: {
          currency,
          income: 0,
          spending: 0,
          expenses: 0,
          refunds: 0,
          spendingByCategory: [],
          incomeByCategory: [],
        },
        spending: new Map(),
        income: new Map(),
      };
      byCurrency.set(currency, acc);
    }
    return acc;
  };
  const add = (map: Map<string | null, number>, key: string | null, delta: number) =>
    map.set(key, (map.get(key) ?? 0) + delta);

  for (const t of transactions) {
    if (!countsTowardBalance(t) || !t.date.startsWith(`${month}-`)) continue;
    if (!isSpendingOrIncome(t.type)) continue;
    const acc = accFor(t.currency);
    const key = topLevel(t.categoryId)?.id ?? null;
    switch (t.type) {
      case 'expense':
        acc.totals.expenses += t.amount;
        add(acc.spending, key, t.amount);
        break;
      case 'refund':
        acc.totals.refunds += t.amount;
        add(acc.spending, key, -t.amount);
        break;
      case 'income':
        acc.totals.income += t.amount;
        add(acc.income, key, t.amount);
        break;
    }
  }

  const toList = (map: Map<string | null, number>): CategoryTotal[] =>
    [...map.entries()]
      .filter(([, amount]) => amount !== 0)
      .map(([categoryId, amount]) => ({
        categoryId,
        name: categoryId ? (categoryById.get(categoryId)?.name ?? 'Unknown') : 'Uncategorized',
        amount,
      }))
      .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));

  return [...byCurrency.values()]
    .map(({ totals, spending, income }) => ({
      ...totals,
      spending: totals.expenses - totals.refunds,
      spendingByCategory: toList(spending),
      incomeByCategory: toList(income),
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export type BaseSummaryTransaction = SummaryTransaction & { baseAmount: number | null };

/**
 * One month's figures in the base currency (SPEC §6.3), from each transaction's stored base
 * amount. A row in the base currency with no base amount yet (saved before Phase 3) counts at its
 * own amount. Other rows without one are left out and counted in `unconvertedCount`.
 */
export function baseMonthSummary(
  transactions: readonly BaseSummaryTransaction[],
  categories: readonly SummaryCategory[],
  month: string,
  baseCurrency: string,
): { totals: CurrencyTotals; unconvertedCount: number } {
  let unconvertedCount = 0;
  const inBase: SummaryTransaction[] = [];
  for (const t of transactions) {
    if (!countsTowardBalance(t) || !t.date.startsWith(`${month}-`) || !isSpendingOrIncome(t.type)) {
      continue;
    }
    const amount = t.baseAmount ?? (t.currency === baseCurrency ? t.amount : null);
    if (amount === null) {
      unconvertedCount++;
      continue;
    }
    inBase.push({ ...t, currency: baseCurrency, amount });
  }
  const [totals] = monthSummary(inBase, categories, month);
  return {
    totals: totals ?? {
      currency: baseCurrency,
      income: 0,
      spending: 0,
      expenses: 0,
      refunds: 0,
      spendingByCategory: [],
      incomeByCategory: [],
    },
    unconvertedCount,
  };
}

export type LedgerTotalsTransaction = Pick<
  Transaction,
  'type' | 'status' | 'currency' | 'amount' | 'baseAmount' | 'categoryId' | 'part' | 'partOfId'
> &
  Partial<Pick<Transaction, 'originalAmount' | 'originalCurrency'>>;

export interface LedgerTotals {
  /** Expenses − refunds, in the base currency's minor units (negative when refunds win). */
  spent: number;
  /** Income, in the base currency's minor units. */
  income: number;
  /** Expenses, refunds and income left out because they have no base amount yet. */
  unconverted: number;
}

/**
 * Spending and income of a list of transactions in the base currency (UX_PLAN U9: the
 * Transactions list's day totals and summary). The rule of Home, Budgets and `/api/spending`
 * (and `baseMonthSummary`): confirmed only, "Value change" left out, spending = expenses −
 * refunds; each row at its stored base amount, or its own amount when it is in the base currency.
 * Other rows without a base amount are counted in `unconverted`. Transfers, investments and
 * redemptions never count. A payment with an owed part counts the owner's share only, and a linked
 * entry (listed on its Owed balance) nothing: its payment has counted it (SPEC v0.63). The caller
 * has already dropped deleted rows (the API never returns them).
 */
export function ledgerTotals(
  txns: readonly LedgerTotalsTransaction[],
  baseCurrency: string,
): LedgerTotals {
  const totals: LedgerTotals = { spent: 0, income: 0, unconverted: 0 };
  for (const t of txns) {
    if (t.status !== 'confirmed' || !isSpendingOrIncome(t.type)) continue;
    if (t.categoryId === VALUE_CHANGE_ID || t.partOfId) continue;
    const own = ownAmount(t);
    const amount = own.baseAmount ?? (own.currency === baseCurrency ? own.amount : null);
    if (amount === null) {
      totals.unconverted++;
      continue;
    }
    if (t.type === 'expense') totals.spent += amount;
    else if (t.type === 'refund') totals.spent -= amount;
    else totals.income += amount;
  }
  return totals;
}
