/**
 * Reset balance (SPEC §6.1, v0.54; Phase 11e): when an account's balance in the app is wrong, the
 * owner sets the right one on a date. The difference has up to two parts, in the account's
 * currency:
 *
 * - **The starting balance is off.** The month tally opens from the previous month's actual
 *   balance (`tally.ts`), the present balance from the opening balance plus every transaction.
 *   Where the ledger disagrees with the account's latest actual balance before the date's month
 *   (the anchor, v0.56), the opening balance is corrected. No spending or stats figure changes,
 *   and no month that opens from an actual balance.
 * - **The rest**, everything since the anchor, is one adjustment that day, exactly like a
 *   month-end gap (§6.4).
 *
 * `accountBalanceAt` reads the facts, `balanceReset` says what would be recorded: the API and the
 * sheet's preview use the same two functions, so what is announced is what is saved.
 */
import { valueUpdate, type ValueUpdate } from './account-value';
import {
  accountBalance,
  countsTowardBalance,
  transactionEffect,
  type BalanceAccount,
  type BalanceTransaction,
} from './balance';
import { addMonths, lastDayOfMonth, monthLabel, monthOf } from './dates';
import { validationError } from './errors';
import type { AccountType, MonthKind, MonthStatus } from './schemas';
import type { AccountBalanceAt, LedgerMonthState, ResetMode } from './statements';

export type ResetTransaction = BalanceTransaction & {
  id: string;
  note: string | null;
  isAdjustment: boolean;
};

export interface MonthState {
  month: string;
  status: MonthStatus;
  kind: MonthKind;
}

export interface AccountBalanceAtInput {
  account: BalanceAccount;
  /** The account's transactions, either side; only confirmed, live ones count. */
  transactions: readonly ResetTransaction[];
  /** The account's actual month-end balances. */
  snapshots: readonly { month: string; balance: number }[];
  /** The months with a close row; any other month is open. */
  closes: readonly MonthState[];
  date: string;
}

function monthState(close: MonthState | undefined): LedgerMonthState {
  if (close?.kind === 'snapshot_only') return 'imported';
  return close?.status === 'locked' ? 'locked' : 'open';
}

/**
 * The first month whose figures a new opening balance would alter, or null: a locked live month
 * without an actual balance for the month before it, since its tally opens from the opening
 * balance (SPEC §6.1). Up to `anchorMonth` an **open** live month counts too when it has an actual
 * balance of its own: its gap would silently disappear. Imported months never count (v0.43).
 */
export function openingBlocker(
  input: Pick<AccountBalanceAtInput, 'account' | 'snapshots' | 'closes'>,
  anchorMonth: string | null = null,
): string | null {
  const actual = new Set(input.snapshots.map((s) => s.month));
  const first = monthOf(input.account.openingDate);
  const blocks = (c: MonthState) => {
    if (c.month < first || actual.has(addMonths(c.month, -1))) return false;
    const state = monthState(c);
    if (state === 'open') {
      return anchorMonth !== null && c.month <= anchorMonth && actual.has(c.month);
    }
    return state === 'locked';
  };
  return (
    input.closes
      .filter(blocks)
      .map((c) => c.month)
      .sort()[0] ?? null
  );
}

/** An account's balance in the app at the end of `date`, with what Reset balance needs. */
export function accountBalanceAt(input: AccountBalanceAtInput): AccountBalanceAt {
  const { account, snapshots, closes, date } = input;
  const month = monthOf(date);
  const live = input.transactions.filter(countsTowardBalance);

  const ledger = accountBalance(account, live, date);
  const anchor = snapshots
    .filter((s) => s.month < month)
    .reduce<AccountBalanceAt['anchor']>(
      (latest, { month: m, balance }) =>
        latest && latest.month > m ? latest : { month: m, balance },
      null,
    );
  const startOffset = anchor
    ? accountBalance(account, live, lastDayOfMonth(anchor.month)) - anchor.balance
    : 0;

  const adjustments = live.filter((t) => t.isAdjustment);
  const lockedLive = closes.some(
    (c) => monthState(c) === 'locked' && c.month >= monthOf(account.openingDate),
  );
  return {
    date,
    ledger,
    expected: ledger - startOffset,
    startOffset,
    anchor,
    neverChecked: snapshots.length === 0 && adjustments.length === 0 && !lockedLive,
    month: monthState(closes.find((c) => c.month === month)),
    openingBlockedBy: openingBlocker(input, startOffset === 0 ? null : (anchor?.month ?? null)),
    laterCount: live.filter((t) => t.date > date).length,
    adjustments: adjustments
      .filter((t) => t.date <= date && (!anchor || monthOf(t.date) > anchor.month))
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((t) => ({
        id: t.id,
        date: t.date,
        effect: transactionEffect(t, account.id),
        note: t.note,
      })),
  };
}

export interface BalanceReset {
  /** Added to the opening balance, signed; 0 when the starting balance is right. */
  openingChange: number;
  /** The adjustment to record on the date, or null when the starting balance explains it all. */
  adjustment: ValueUpdate | null;
  /** Why it can't be saved, in words, with the month to open; null when it can. */
  problem: { month: string; message: string } | null;
}

/**
 * What a reset to `target` records (`mode`: `ResetBalanceSchema`). Afterwards the ledger at the
 * date is `target`, and so is what the month's tally expects. In an imported month only the
 * starting balance can be corrected, whatever the mode.
 */
export function balanceReset(input: {
  accountType: AccountType;
  at: AccountBalanceAt;
  target: number;
  mode: ResetMode;
}): BalanceReset {
  const { accountType, at, target, mode } = input;
  const imported = at.month === 'imported';
  if (mode === 'opening' && !imported && !at.neverChecked) {
    throw validationError(
      'This account was checked before, so only the part before that can correct its starting balance',
      'mode',
    );
  }
  const whole = imported || mode === 'opening';
  // `0 - x`, so nothing to correct is never −0.
  const openingChange = whole ? target - at.ledger : 0 - at.startOffset;
  const adjustment =
    whole || at.expected === target ? null : valueUpdate(accountType, at.expected, target);
  return { openingChange, adjustment, problem: resetProblem(at, openingChange) };
}

function resetProblem(at: AccountBalanceAt, openingChange: number): BalanceReset['problem'] {
  if (at.month === 'locked') {
    const month = monthOf(at.date);
    return {
      month,
      message: `${monthLabel(month)} is locked. Unlock it, or choose a date in an open month.`,
    };
  }
  if (openingChange !== 0 && at.openingBlockedBy) {
    const label = monthLabel(at.openingBlockedBy);
    return {
      month: at.openingBlockedBy,
      message: `The starting balance is off, but ${label} opens from it. First record the gaps from ${label} on in their month closes (unlock a locked month).`,
    };
  }
  return null;
}
