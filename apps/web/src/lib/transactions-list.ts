/**
 * The Transactions list's pure parts (UX_PLAN U9): its URL parameters, the query it sends, the
 * day groups with their totals, the sort, and the texts of the range chip and the summary.
 */
import {
  ledgerTotals,
  TXN_TYPES,
  type Account,
  type LedgerTotals,
  type LedgerTotalsTransaction,
  type Transaction,
  type TransactionQuery,
  type TxnType,
} from '@mm/core';
import { shortDate } from './dates';
import { wholeIsZero } from './money-display';

export type ListSort = 'date' | 'amount';
export type ListKind = 'spending' | 'income';
/** What the day headers add up. */
export type ListMeasure = 'spending' | 'income' | 'none';

/** The list's URL parameters (`month` is read by `useMonthParam`). */
export interface ListParams {
  accountId: string;
  categoryId: string;
  type: TxnType | '';
  q: string;
  /** A label (trip, event) can span months, so filtering by one lists every month. */
  label: string;
  /** Drill-down from Stats: a date range, spending or income only, one merchant. */
  from: string;
  to: string;
  kind: ListKind | '';
  merchant: string;
  sort: ListSort;
  /** The transaction open in the Mac's pane (Session B). */
  txn: string;
  /** A date range is set: the range chip replaces the month picker. */
  ranged: boolean;
  /** Any filter is set: Clear filters shows, and the empty state says so. */
  filtered: boolean;
}

/** What Clear filters removes (the month, range dates and sort stay). */
export const FILTER_KEYS = [
  'accountId',
  'categoryId',
  'type',
  'q',
  'label',
  'kind',
  'merchant',
] as const;

/** What the range chip's ✕ (Back to months) removes. */
export const RANGE_KEYS = ['from', 'to', 'kind', 'merchant'] as const;

export function readListParams(params: URLSearchParams): ListParams {
  const get = (key: string) => params.get(key) ?? '';
  const rawType = get('type');
  const type = (TXN_TYPES as readonly string[]).includes(rawType) ? (rawType as TxnType) : '';
  const rawKind = get('kind');
  const kind = rawKind === 'spending' || rawKind === 'income' ? rawKind : '';
  const p = {
    accountId: get('accountId'),
    categoryId: get('categoryId'),
    type,
    q: get('q'),
    label: get('label'),
    from: get('from'),
    to: get('to'),
    kind,
    merchant: get('merchant'),
    sort: get('sort') === 'amount' ? 'amount' : 'date',
    txn: get('txn'),
  } as const;
  return {
    ...p,
    ranged: Boolean(p.from && p.to),
    filtered: Boolean(
      p.accountId || p.categoryId || p.type || p.q || p.label || p.kind || p.merchant,
    ),
  };
}

/** The query the list loads: one month, or every month for a label, or the drill-down's range. */
export function listQuery(p: ListParams, month: string): TransactionQuery {
  return {
    month: p.label || p.ranged ? undefined : month,
    ...(p.ranged ? { from: p.from, to: p.to } : {}),
    kind: p.kind || undefined,
    merchant: p.merchant || undefined,
    label: p.label || undefined,
    accountId: p.accountId || undefined,
    categoryId: p.categoryId || undefined,
    type: p.type || undefined,
    q: p.q || undefined,
  };
}

/** The exported file's name part: the range, "label", or the month. */
export function exportSpan(p: ListParams, month: string): string {
  return p.ranged ? `${p.from}_${p.to}` : p.label ? 'label' : month;
}

/**
 * What the day headers add up (UX_PLAN U9, decision 3): spending, or income for a list filtered
 * to income, or nothing for transfers, investments and redemptions.
 */
export function listMeasure(p: Pick<ListParams, 'type' | 'kind'>): ListMeasure {
  if (p.type === 'income' || p.kind === 'income') return 'income';
  if (p.type === 'transfer' || p.type === 'investment' || p.type === 'redemption') return 'none';
  return 'spending';
}

/**
 * A day header's total: what it shows and how. Net spending reads "−₹720" (`spent`), net refunds
 * "+₹50" in green (`refund`), income "+₹…" in green; a total that shows as ₹0 in whole units
 * (zero, or under half a unit) shows nothing, never "−₹0" (U16, decision 8).
 */
export function dayTotal(
  totals: LedgerTotals,
  measure: ListMeasure,
  currency: string,
): { amount: number; tone: 'spent' | 'refund' | 'income' } | null {
  if (measure === 'income') {
    return wholeIsZero(totals.income, currency) ? null : { amount: totals.income, tone: 'income' };
  }
  if (measure === 'spending' && !wholeIsZero(totals.spent, currency)) {
    return totals.spent > 0
      ? { amount: totals.spent, tone: 'spent' }
      : { amount: -totals.spent, tone: 'refund' };
  }
  return null;
}

export interface LedgerDay<T> {
  date: string;
  txns: T[];
  totals: LedgerTotals;
}

/**
 * A list's spending and income in the base currency: the owner's share of each payment. In an Owed
 * balance's list (`owedId`), a payment received shows only what it paid back; the income in it went
 * to the account that got it, as in Stats (SPEC v0.64), so it isn't counted here.
 */
export const listTotals = (
  txns: readonly LedgerTotalsTransaction[],
  baseCurrency: string,
  owedId?: string,
): LedgerTotals =>
  ledgerTotals(
    owedId === undefined ? txns : txns.filter((t) => t.part?.accountId !== owedId),
    baseCurrency,
  );

/** Day groups in the server's order (newest first), each with its `listTotals`. */
export function groupLedger<T extends LedgerTotalsTransaction & { date: string }>(
  txns: readonly T[],
  baseCurrency: string,
  owedId?: string,
): LedgerDay<T>[] {
  const groups: { date: string; txns: T[] }[] = [];
  const byDate = new Map<string, { date: string; txns: T[] }>();
  for (const t of txns) {
    const group = byDate.get(t.date);
    if (group) group.txns.push(t);
    else {
      const next = { date: t.date, txns: [t] };
      byDate.set(t.date, next);
      groups.push(next);
    }
  }
  return groups.map((g) => ({ ...g, totals: listTotals(g.txns, baseCurrency, owedId) }));
}

/**
 * The Owed balance a list is filtered by, or undefined: its rows then show what each entry did to
 * the balance (SPEC §6.2 *Owed*). Filtered by any other account, a row is as in the whole list.
 */
export const owedFilter = (
  p: Pick<ListParams, 'accountId'>,
  accounts: readonly Pick<Account, 'id' | 'type'>[],
): string | undefined => accounts.find((a) => a.id === p.accountId && a.type === 'lent')?.id;

/**
 * The list in the chosen order: the server's (date, newest first) or by amount, largest first
 * (the base amount when there is one, else the row's own), ties newest first. Stable. A payment
 * counts whole, as it is shown; in an Owed balance's list, a payment received counts what it paid
 * back.
 */
export function sortLedger<T extends Pick<Transaction, 'date' | 'amount' | 'baseAmount' | 'part'>>(
  txns: readonly T[],
  sort: ListSort,
  owedId?: string,
): T[] {
  if (sort === 'date') return [...txns];
  const value = (t: T) => {
    const shown = owedId !== undefined && t.part?.accountId === owedId ? t.part : t;
    return shown.baseAmount ?? shown.amount;
  };
  return txns
    .map((t, i) => ({ t, i }))
    .sort((a, b) => value(b.t) - value(a.t) || b.t.date.localeCompare(a.t.date) || a.i - b.i)
    .map(({ t }) => t);
}

/** The range chip: "1 Feb 2019 – 28 Feb 2019 · spending · Swiggy". */
export function rangeText(from: string, to: string, kind: ListKind | '', merchant: string): string {
  return [`${shortDate(from)} – ${shortDate(to)}`, kind || null, merchant || null]
    .filter(Boolean)
    .join(' · ');
}

/** The Type filter's names: the Add form's (D3), not the short "Invest"/"Redeem". */
export const TYPE_FILTER_LABEL: Record<TxnType, string> = {
  expense: 'Expense',
  income: 'Income',
  transfer: 'Transfer',
  refund: 'Refund',
  investment: 'Buy investment',
  redemption: 'Sell investment',
};

/**
 * The summary after the count: "Spent ₹48,250", "In ₹1,20,000", "2 not converted"; each part
 * that is zero is left out. Net refunds read "Refunded ₹50". `format` gives whole units (D2).
 */
export function summaryParts(totals: LedgerTotals, format: (minor: number) => string): string[] {
  return [
    totals.spent > 0 ? `Spent ${format(totals.spent)}` : null,
    totals.spent < 0 ? `Refunded ${format(-totals.spent)}` : null,
    totals.income > 0 ? `In ${format(totals.income)}` : null,
    totals.unconverted > 0 ? `${totals.unconverted} not converted` : null,
  ].filter((p): p is string => p !== null);
}
