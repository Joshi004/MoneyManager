/**
 * Month-end close and tally (SPEC §6.4, "Precise definitions"). Pure functions: the API loads the
 * rows, this computes every figure, and the result is what a locked month stores.
 *
 * Rates here are "1 unit of the currency = x base", scaled by 10¹⁰ (the same convention as
 * `transactions.base_rate`), so `applyRate` converts directly.
 */
import type { ImportedMonthView } from './imported-month';
import { accountBalance, countsTowardBalance, transactionEffect } from './balance';
import type { BalanceTransaction } from './balance';
import type { CoveredGap } from './covered-gap';
import { DIVIDEND_ID, INTEREST_ID, SALARY_ID } from './categories';
import { addMonths, lastDayOfMonth } from './dates';
import { applyRate } from './fx';
import type { MonthHolding } from './month-prices';
import type {
  Account,
  AccountType,
  CategoryTotal,
  MonthKind,
  MonthRateSource,
  MonthStatus,
  Transaction,
} from './schemas';
import { baseMonthSummary, type SummaryCategory } from './summary';

/** Account types counted in Total Cash. `other` accounts are reconciled but sit outside it. */
export function isTotalCashType(type: AccountType): boolean {
  return type !== 'other';
}

export type TallyAccount = Pick<
  Account,
  'id' | 'name' | 'type' | 'currency' | 'openingBalance' | 'openingDate' | 'status' | 'closedOn'
>;

export type TallyTransaction = BalanceTransaction &
  Pick<Transaction, 'currency' | 'categoryId' | 'baseAmount' | 'counterBaseAmount'> &
  Partial<Pick<Transaction, 'id' | 'partOfId'>>;

export interface TallyInput {
  month: string;
  baseCurrency: string;
  accounts: readonly TallyAccount[];
  /** Confirmed, non-deleted transactions; anything after the month is ignored. */
  transactions: readonly TallyTransaction[];
  categories: readonly SummaryCategory[];
  /** Actual closing balances of the previous month, by account id. */
  previousSnapshots: ReadonlyMap<string, number>;
  /**
   * After an imported month: the cash sheet's own balances, which `previousSnapshots` may correct
   * (SPEC §6.1, v0.59). Null when the previous month is live.
   */
  sheetBalances?: ReadonlyMap<string, number> | null;
  /** Actual closing balances of this month, by account id. */
  snapshots: ReadonlyMap<string, number>;
  /** This month's month-end rate per foreign currency ("1 currency = x base", scaled). */
  closingRates: Readonly<Record<string, number>>;
  /** The previous month-end rate per foreign currency. */
  openingRates: Readonly<Record<string, number>>;
  /**
   * Legacy figures stored with the previous month's close, if it is locked. `otherIncluded`: its
   * Asset Value already counts the `other` accounts (a live close from Phase 8.7 on); otherwise
   * (an imported month: the sheet's portfolio only) their opening values are added to it, so
   * market gain doesn't count what they held before.
   */
  previous: {
    legacyTotalCash: number | null;
    assetValue: number | null;
    otherIncluded?: boolean;
  } | null;
  /**
   * Phase 8.7 (SPEC v0.21): the holdings at the month's end at its month-end prices (current
   * prices for a month that hasn't ended), pending units at cost, in the base currency, and the
   * held instruments without a price. Omitted: Asset Value = previous + Net invested.
   */
  portfolio?: { value: number; missingPrices: string[] };
  /**
   * Realized P&L of the month's sells, in the base currency (SPEC §6.6 "Booked profit"); counted
   * in realized passive income. 0 when omitted.
   */
  bookedProfit?: number;
}

export interface TallyAccountRow {
  accountId: string;
  name: string;
  type: AccountType;
  currency: string;
  inTotalCash: boolean;
  /** Still open on the month's last day (closed accounts need no actual balance). */
  openAtMonthEnd: boolean;
  /** All amounts below up to `actual` are in the account's currency. */
  opening: number;
  openingSource: 'snapshot' | 'computed';
  flows: number;
  expected: number;
  actual: number | null;
  /**
   * No balance was entered for an Owed balance, so `actual` is the app's own figure (SPEC §6.4,
   * v0.63): nothing to compare it with. Left out once one is entered.
   */
  filled?: true;
  /** expected − actual (positive = money missing from the account). */
  unaccounted: number | null;
  // In the base currency:
  openingBase: number;
  flowsBase: number;
  expectedBase: number;
  actualBase: number | null;
  unaccountedBase: number | null;
  /** Foreign accounts only; 0 for base-currency accounts. */
  fxRevaluation: number;
  /**
   * After an imported month, on a Total Cash account: `openingBase` − the cash sheet's figure (0
   * where it had none). Left out when they agree (SPEC v0.59).
   */
  startCorrected?: number;
  /** With `startCorrected`: the sheet had no balance for the account. */
  notOnSheet?: boolean;
}

export interface TallyTotals {
  openingTotalCash: number;
  /** Actual balances; expected where an actual one is still missing (draft). */
  closingTotalCash: number;
  income: number;
  expenses: number;
  refunds: number;
  /** Expenses − refunds (gaps recorded as "Unaccounted" included). */
  countedExpense: number;
  netInvested: number;
  /**
   * The part of Net invested made of transfers between Total Cash and `other` accounts (SPEC
   * v0.41), signed like it. Absent on tallies stored before v0.41.
   */
  netInvestedOther?: number;
  conversionDifference: number;
  fxRevaluation: number;
  /** FX revaluation + conversion differences (positive = gain). */
  fxEffect: number;
  /** Opening Total Cash + income − closing Total Cash (the sheet's "Total Reduction" basis). */
  impliedOutflow: number;
  impliedSpend: number;
  unaccountedSpend: number;
  /** The rows' `startCorrected`, added up: not income, spending or a gain. Left out when 0. */
  startCorrected?: number;
}

/** The old cash sheet's figures as the app reads them (SPEC §6.4 legacy table, v0.7). */
export interface LegacyMetrics {
  previousTotalCash: number;
  /** Total Cash, credit-card debt included (the sheet netted card dues into HDFC and Axis). */
  totalCash: number;
  fixedIncome: number;
  otherIncome: number;
  totalReduction: number;
  invested: number;
  /** Invested + Counted expense − Total Reduction (= FX effect − Unaccounted spend). */
  deficit: number;
  assetValue: number;
  cashAssetEq: number;
  /** Interest + Dividend income + booked profit on the month's sells (Phase 7). */
  realizedPassiveIncome: number;
  /** Asset Value − previous Asset Value − Invested (0 until Phases 7–8 value holdings). */
  marketGain: number;
  /** Phase 8.7: Asset Value's parts, the holdings and the `other` accounts' closing balances. */
  portfolioValue?: number;
  otherValue?: number;
}

export interface MonthTally {
  month: string;
  baseCurrency: string;
  accounts: TallyAccountRow[];
  totals: TallyTotals;
  legacy: LegacyMetrics;
  /** Base currency, Total Cash accounts only (matches `countedExpense` and `income`). */
  spendingByCategory: CategoryTotal[];
  incomeByCategory: CategoryTotal[];
  /** Foreign transactions in the month without a base amount (counted as 0). */
  unconvertedCount: number;
  /** Accounts open at month end without an actual balance yet (never an Owed balance). */
  missingSnapshots: string[];
  /** Foreign currencies without a month-end (or opening) rate; their accounts count as 0. */
  missingRates: string[];
  /** Held instruments without a month-end price (Phase 8.7); they count as 0. */
  missingPrices: string[];
}

/**
 * An account belongs to month M if it was opened by M's last day and either wasn't closed before
 * M's first day or still has transactions in M.
 */
function inMonth(a: TallyAccount, month: string, hasTxns: boolean): boolean {
  if (a.openingDate > lastDayOfMonth(month)) return false;
  const closedBefore = a.status === 'closed' && a.closedOn !== null && a.closedOn < `${month}-01`;
  return !closedBefore || hasTxns;
}

export function computeTally(input: TallyInput): MonthTally {
  const { month, baseCurrency: base } = input;
  const monthEnd = lastDayOfMonth(month);
  const previousEnd = lastDayOfMonth(addMonths(month, -1));
  const byId = new Map(input.accounts.map((a) => [a.id, a]));

  const counted = input.transactions.filter((t) => countsTowardBalance(t) && t.date <= monthEnd);
  // M's transactions, keeping the opening-date rule of balances (SPEC §6.1).
  const touches = (t: TallyTransaction, id: string) =>
    t.accountId === id || (t.type === 'transfer' && t.counterAccountId === id);
  const inM = counted.filter((t) => t.date.startsWith(`${month}-`));
  const touched = new Set(inM.flatMap((t) => [t.accountId, t.counterAccountId ?? t.accountId]));
  const scope = input.accounts.filter((a) => inMonth(a, month, touched.has(a.id)));
  const scopeIds = new Set(scope.map((a) => a.id));
  const isTc = (id: string | null) => {
    const a = id ? byId.get(id) : undefined;
    return !!a && scopeIds.has(a.id) && isTotalCashType(a.type);
  };
  const isOther = (id: string | null) => {
    const a = id ? byId.get(id) : undefined;
    return !!a && scopeIds.has(a.id) && !isTotalCashType(a.type);
  };
  const applies = (t: TallyTransaction, id: string | null) => {
    const a = id ? byId.get(id) : undefined;
    return !!a && t.date >= a.openingDate;
  };

  // Base amounts of each side; null when a foreign side has none (saved before Phase 3).
  const unconverted = new Set<TallyTransaction>();
  const sentBase = (t: TallyTransaction): number => {
    const v = t.baseAmount ?? (t.currency === base ? t.amount : null);
    if (v === null) unconverted.add(t);
    return v ?? 0;
  };
  const receivedBase = (t: TallyTransaction): number => {
    const counterCurrency = byId.get(t.counterAccountId ?? '')?.currency;
    const v =
      t.counterBaseAmount ?? (counterCurrency === base ? (t.counterAmount ?? t.amount) : null);
    if (v === null) unconverted.add(t);
    return v ?? 0;
  };

  // A rate is needed only for a non-zero foreign amount; a missing one counts as 0 and is listed.
  const missingRates = new Set<string>();
  const toBase = (amount: number, currency: string, table: Readonly<Record<string, number>>) => {
    if (currency === base || amount === 0) return amount;
    const r = table[currency];
    if (r === undefined) {
      missingRates.add(currency);
      return 0;
    }
    return applyRate(amount, currency, base, r);
  };

  const rows: TallyAccountRow[] = scope.map((a) => {
    const prevSnapshot = input.previousSnapshots.get(a.id);
    const opening = prevSnapshot ?? accountBalance(a, counted, previousEnd);
    let flows = 0;
    let flowsBase = 0;
    for (const t of inM) {
      if (!touches(t, a.id) || t.date < a.openingDate) continue;
      flows += transactionEffect(t, a.id);
      if (t.accountId === a.id) {
        const sign = t.type === 'income' || t.type === 'refund' || t.type === 'redemption' ? 1 : -1;
        flowsBase += sign * sentBase(t);
      }
      if (t.type === 'transfer' && t.counterAccountId === a.id) flowsBase += receivedBase(t);
    }
    const expected = opening + flows;
    const openAtMonthEnd = !(
      a.status === 'closed' &&
      a.closedOn !== null &&
      a.closedOn <= monthEnd
    );
    const entered = input.snapshots.get(a.id) ?? null;
    // An Owed balance has no statement: the app's own figure stands until one is entered.
    const filled = entered === null && a.type === 'lent' && openAtMonthEnd;
    const actual = filled ? expected : entered;
    const unaccounted = actual === null ? null : expected - actual;
    const openingBase = toBase(opening, a.currency, input.openingRates);
    const expectedBase = toBase(expected, a.currency, input.closingRates);
    const onSheet = input.sheetBalances?.get(a.id);
    // `other` accounts aside: the sheet's net worth never counted them.
    const startCorrected =
      input.sheetBalances && isTotalCashType(a.type)
        ? openingBase - toBase(onSheet ?? 0, a.currency, input.openingRates)
        : 0;
    return {
      accountId: a.id,
      name: a.name,
      type: a.type,
      currency: a.currency,
      inTotalCash: isTotalCashType(a.type),
      openAtMonthEnd,
      opening,
      openingSource: prevSnapshot === undefined ? 'computed' : 'snapshot',
      flows,
      expected,
      actual,
      ...(filled ? { filled } : {}),
      unaccounted,
      openingBase,
      flowsBase,
      expectedBase,
      actualBase: actual === null ? null : toBase(actual, a.currency, input.closingRates),
      unaccountedBase:
        unaccounted === null ? null : toBase(unaccounted, a.currency, input.closingRates),
      // 0 for an account in the base currency, except an Owed one whose part was paid from a foreign
      // account: the part is valued at the payment's rate (SPEC §6.2), not at its own amount.
      fxRevaluation: expectedBase - openingBase - flowsBase,
      ...(startCorrected === 0
        ? {}
        : { startCorrected, ...(onSheet === undefined ? { notOnSheet: true } : {}) }),
    };
  });

  // Overall tally over the Total Cash accounts.
  const tcRows = rows.filter((r) => r.inTotalCash);
  const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
  const closingOf = (r: TallyAccountRow) => r.actualBase ?? r.expectedBase;
  let income = 0;
  let expenses = 0;
  let refunds = 0;
  let netInvested = 0;
  let netInvestedOther = 0;
  let conversionDifference = 0;
  const tcTxns: (TallyTransaction & { baseAmount: number })[] = [];
  // Somebody else's part of a payment made from, or received in, an `other` account (owed.ts): the
  // payment is neither spending nor income here, so its linked entry isn't either. It is value that
  // moved between that account and the Owed balance.
  const linkedTo = new Set(inM.flatMap((t) => t.partOfId ?? []));
  const outsideTc = new Set(
    inM
      .filter((t) => t.id !== undefined && linkedTo.has(t.id))
      .filter((t) => isOther(t.type === 'transfer' ? t.counterAccountId : t.accountId))
      .map((t) => t.id),
  );
  for (const t of inM) {
    if (t.type === 'transfer') {
      const fromTc = isTc(t.accountId) && applies(t, t.accountId);
      const toTc = isTc(t.counterAccountId) && applies(t, t.counterAccountId);
      if (fromTc && toTc) conversionDifference += receivedBase(t) - sentBase(t);
      else if (fromTc && isOther(t.counterAccountId)) {
        const sent = sentBase(t);
        netInvested += sent;
        netInvestedOther += sent;
      } else if (toTc && isOther(t.accountId)) {
        const received = receivedBase(t);
        netInvested -= received;
        netInvestedOther -= received;
      }
      continue;
    }
    if (!isTc(t.accountId) || !applies(t, t.accountId)) continue;
    // Money into or out of a holding: invested, not spent or earned (SPEC §6.4, v0.12).
    if (t.type === 'investment' || t.type === 'redemption') {
      netInvested += t.type === 'investment' ? sentBase(t) : -sentBase(t);
      continue;
    }
    const amount = sentBase(t);
    if (t.partOfId && outsideTc.has(t.partOfId)) {
      netInvested -= amount;
      netInvestedOther -= amount;
      continue;
    }
    if (t.type === 'income') income += amount;
    else if (t.type === 'expense') expenses += amount;
    else refunds += amount;
    tcTxns.push({ ...t, baseAmount: amount });
  }
  const openingTotalCash = sum(tcRows.map((r) => r.openingBase));
  const closingTotalCash = sum(tcRows.map(closingOf));
  const fxRevaluation = sum(tcRows.map((r) => r.fxRevaluation));
  const fxEffect = fxRevaluation + conversionDifference;
  const countedExpense = expenses - refunds;
  const impliedOutflow = openingTotalCash + income - closingTotalCash;
  const impliedSpend = impliedOutflow - netInvested + fxEffect;

  // Category breakdown (base currency, Total Cash accounts) and the legacy income splits.
  const { totals: byCategory } = baseMonthSummary(tcTxns, input.categories, month, base);
  const incomeIn = (ids: readonly string[]) =>
    sum(
      byCategory.incomeByCategory
        .filter((c) => ids.includes(c.categoryId ?? ''))
        .map((c) => c.amount),
    );

  // Legacy Total Cash = Total Cash, card debt included (SPEC v0.7).
  const legacyTotalCash = closingTotalCash;
  // The sheet's total with the corrected starting balances, so they aren't money that left.
  const startCorrected = sum(tcRows.map((r) => r.startCorrected ?? 0));
  const previousTotalCash =
    input.previous?.legacyTotalCash == null
      ? openingTotalCash
      : input.previous.legacyTotalCash + startCorrected;
  const fixedIncome = incomeIn([SALARY_ID]);
  const totalReduction = previousTotalCash + income - legacyTotalCash;
  let previousAssetValue = input.previous?.assetValue ?? 0;
  let assetValue = previousAssetValue + netInvested;
  let parts: Pick<LegacyMetrics, 'portfolioValue' | 'otherValue'> = {};
  if (input.portfolio) {
    // SPEC v0.21: the holdings at month-end prices + the `other` accounts' closing balances.
    const otherRows = rows.filter((r) => !r.inTotalCash);
    const otherValue = sum(otherRows.map(closingOf));
    // Their opening values join the previous Asset Value when it doesn't count them: an imported
    // (or missing) previous figure, or an account opened this month (SPEC v0.41), so the value an
    // asset starts with isn't market gain.
    const openedInMonth = (r: TallyAccountRow) =>
      (byId.get(r.accountId)?.openingDate ?? '') >= `${month}-01`;
    const notInPrevious = input.previous?.otherIncluded
      ? otherRows.filter(openedInMonth)
      : otherRows;
    previousAssetValue += sum(notInPrevious.map((r) => r.openingBase));
    assetValue = input.portfolio.value + otherValue;
    parts = { portfolioValue: input.portfolio.value, otherValue };
  }

  return {
    month,
    baseCurrency: base,
    accounts: rows,
    totals: {
      openingTotalCash,
      closingTotalCash,
      income,
      expenses,
      refunds,
      countedExpense,
      netInvested,
      netInvestedOther,
      conversionDifference,
      fxRevaluation,
      fxEffect,
      impliedOutflow,
      impliedSpend,
      unaccountedSpend: impliedSpend - countedExpense,
      ...(startCorrected === 0 ? {} : { startCorrected }),
    },
    legacy: {
      previousTotalCash,
      totalCash: legacyTotalCash,
      fixedIncome,
      otherIncome: income - fixedIncome,
      totalReduction,
      invested: netInvested,
      deficit: netInvested + countedExpense - totalReduction,
      assetValue,
      cashAssetEq: legacyTotalCash + assetValue,
      realizedPassiveIncome: incomeIn([INTEREST_ID, DIVIDEND_ID]) + (input.bookedProfit ?? 0),
      marketGain: assetValue - previousAssetValue - netInvested,
      ...parts,
    },
    spendingByCategory: byCategory.spendingByCategory,
    incomeByCategory: byCategory.incomeByCategory,
    unconvertedCount: unconverted.size,
    missingSnapshots: rows
      .filter((r) => r.openAtMonthEnd && r.actual === null)
      .map((r) => r.accountId),
    missingRates: [...missingRates].sort(),
    missingPrices: input.portfolio?.missingPrices ?? [],
  };
}

/**
 * A tally stored by a lock before SPEC v0.7 had one `passiveIncome` figure (Interest + Dividend).
 * Read it as the realized part, with no market gain, so old stored figures still display.
 */
export function normalizeStoredTally(stored: MonthTally): MonthTally {
  // Stored before Phase 8.7: no month-end prices.
  const withPrices = stored.missingPrices ? stored : { ...stored, missingPrices: [] };
  const legacy = stored.legacy as LegacyMetrics & { passiveIncome?: number };
  if (legacy.realizedPassiveIncome !== undefined) return withPrices;
  const { passiveIncome, ...rest } = legacy;
  return {
    ...withPrices,
    legacy: { ...rest, realizedPassiveIncome: passiveIncome ?? 0, marketGain: 0 },
  };
}

/** Foreign currencies used by the accounts of a month (those that need month-end rates). */
export function foreignCurrencies(tally: Pick<MonthTally, 'accounts' | 'baseCurrency'>): string[] {
  return [
    ...new Set(tally.accounts.map((r) => r.currency).filter((c) => c !== tally.baseCurrency)),
  ].sort();
}

/**
 * What "Record gap as Unaccounted" creates for a gap (expected − actual, account currency):
 * an expense when money is missing, an income when there is more than expected. Null if none.
 */
export function gapAdjustment(gap: number): { type: 'expense' | 'income'; amount: number } | null {
  if (gap === 0) return null;
  return gap > 0 ? { type: 'expense', amount: gap } : { type: 'income', amount: -gap };
}

/** Why a month can't be locked yet (SPEC §6.4); empty when it can. */
export function lockBlockers(
  tally: MonthTally,
  opts: { ended: boolean; accountName?: (id: string) => string },
): string[] {
  const out: string[] = [];
  if (!opts.ended) out.push('The month hasn’t ended yet.');
  if (tally.missingSnapshots.length > 0) {
    const names = tally.missingSnapshots.map((id) => opts.accountName?.(id) ?? id);
    out.push(`Enter the actual balance for ${names.join(', ')}.`);
  }
  if (tally.missingRates.length > 0) {
    out.push(`Enter the month-end rate for ${tally.missingRates.join(', ')}.`);
  }
  if (tally.missingPrices.length > 0) {
    out.push(`Enter the month-end price for ${tally.missingPrices.join(', ')}.`);
  }
  if (tally.unconvertedCount > 0) {
    out.push(
      `${tally.unconvertedCount} foreign transaction(s) have no amount in ${tally.baseCurrency}: open and save each one.`,
    );
  }
  return out;
}

// ---------- API responses ----------

export interface MonthRate {
  currency: string;
  /** This month's month-end rate ("1 currency = x base", scaled); null until one is found. */
  closingRate: number | null;
  closingSource: MonthRateSource | null;
  /** The date the closing rate was published for (the month's last day, or the latest rate's). */
  closingRateDate: string | null;
  /** The previous month-end rate used for the FX revaluation. */
  openingRate: number | null;
  /** previous: the previous month's stored rate; this: stored with this month (no previous close). */
  openingFrom: 'previous' | 'this' | null;
}

export interface UnlockEntry {
  at: string;
  reason: string;
}

export interface MonthDetail {
  month: string;
  status: MonthStatus;
  kind: MonthKind;
  /** The month is over (only ended months can be locked). */
  ended: boolean;
  notes: string | null;
  lockedAt: string | null;
  unlockLog: UnlockEntry[];
  /**
   * Live for an open month; the stored figures for a locked one. Null for an imported month,
   * whose figures are the sheet's (`imported`).
   */
  tally: MonthTally | null;
  /** An imported month (kind `snapshot_only`); null otherwise. */
  imported: ImportedMonthView | null;
  rates: MonthRate[];
  /** An open live month's holdings at its end with their month-end prices (Phase 8.7c); else empty. */
  holdings: MonthHolding[];
  canLock: boolean;
  lockBlockers: string[];
  /** An open live month's gaps that a later adjustment already covers (SPEC v0.58). */
  coveredGaps?: CoveredGap[];
}

/** A month with a live or stored tally: what the Close Month wizard works on. */
export type LiveMonthDetail = MonthDetail & { tally: MonthTally };

export interface MonthHeadline {
  totalCash: number;
  income: number;
  countedExpense: number;
  netInvested: number;
  /** 0 for an imported month by convention: the sheet's Deficit holds it (SPEC v0.41). */
  fxEffect: number;
  unaccountedSpend: number;
  /** The holdings and `other` accounts at month-end (SPEC §6.4); null when not stored. */
  assetValue: number | null;
  /** Asset Value − previous Asset Value − Net invested; for an imported month the sheet's Passive Income. */
  marketGain: number | null;
  /** The month-end net worth: Total Cash + Asset Value (0 when not stored), as in reports. */
  cashAssetEq: number;
  /** The first live month after imported ones: `TallyTotals.startCorrected`, when not 0. */
  startCorrected?: number;
}

/** The columns of a `month_closes` row its headline reads (the months list and reports). */
export interface HeadlineCloseRow {
  status: string;
  kind: string;
  totalCash: number | null;
  income: number | null;
  countedExpense: number | null;
  netInvested: number | null;
  fxEffect: number | null;
  unaccountedSpend: number | null;
  assetValue: number | null;
  marketGain: number | null;
  /** `totals.startCorrected` of the stored tally, if any. */
  startCorrected?: number | null;
}

/**
 * A close's stored headline figures: a locked month's, or an imported one's (it keeps the sheet's
 * figures while unlocked); none while a live month is open or for a combined month (no Total Cash).
 * One rule for the months list and reports (UX_PLAN U13), so both build the same bridge.
 */
export function closeHeadline(r: HeadlineCloseRow): MonthHeadline | null {
  if ((r.status !== 'locked' && r.kind !== 'snapshot_only') || r.totalCash === null) return null;
  return {
    totalCash: r.totalCash,
    income: r.income ?? 0,
    countedExpense: r.countedExpense ?? 0,
    netInvested: r.netInvested ?? 0,
    fxEffect: r.fxEffect ?? 0,
    unaccountedSpend: r.unaccountedSpend ?? 0,
    assetValue: r.assetValue ?? null,
    marketGain: r.marketGain ?? null,
    // The month-end net worth, by the same rule as reports (SPEC v0.41).
    cashAssetEq: r.totalCash + (r.assetValue ?? 0),
    ...(r.startCorrected ? { startCorrected: r.startCorrected } : {}),
  };
}

export interface MonthListItem {
  month: string;
  status: MonthStatus;
  lockedAt: string | null;
  kind: MonthKind;
  /** For an imported month the sheet skipped: the month its figures are part of. */
  combinedInto: string | null;
  /** Stored figures of a locked month (or of an imported one); null while open. */
  headline: MonthHeadline | null;
}
