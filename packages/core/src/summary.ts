import { countsTowardBalance } from './balance';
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
