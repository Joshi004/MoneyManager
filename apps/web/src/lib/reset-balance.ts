/**
 * Reset balance in words (SPEC §6.1, v0.54): the sheet's preview says what will be recorded, the
 * toast what was. The figures come from core's `balanceReset` or the API's answer.
 */
import type { Account, AccountBalanceAt, MonthListItem } from '@mm/core';
import { isTotalCashType, monthOf } from '@mm/core';
import { shortDate } from './dates';
import { shownBalance } from './month-close';

type Money = (minor: number, currency: string) => string;

export interface ResetParts {
  openingChange: number;
  adjustment: { type: string; amount: number } | null;
}

/** "Starting balance corrected by ₹500. ₹200 recorded as unaccounted spending." */
export function resetText(
  parts: ResetParts,
  account: Pick<Account, 'type' | 'currency'>,
  money: Money,
): string {
  const { openingChange, adjustment } = parts;
  const asValue = !isTotalCashType(account.type);
  const out: string[] = [];
  if (openingChange !== 0) {
    out.push(
      `Starting ${asValue ? 'value' : 'balance'} corrected by ${money(Math.abs(openingChange), account.currency)}.`,
    );
  }
  if (adjustment) {
    const amount = money(adjustment.amount, account.currency);
    const less = adjustment.type === 'expense';
    out.push(
      asValue
        ? `${amount} ${less ? 'less' : 'more'}, recorded as a value change (not income or spending).`
        : `${amount} recorded as unaccounted ${less ? 'spending' : 'income'}.`,
    );
  }
  return out.join(' ') || 'Same as the app’s balance.';
}

/** "On 1 Nov 2026: ₹0 → ₹500. Not spending or income." for a corrected starting balance. */
export function startText(
  openingChange: number,
  account: Pick<Account, 'type' | 'currency' | 'openingBalance' | 'openingDate'>,
  money: Money,
): string {
  const shown = (minor: number) => money(shownBalance(account, minor), account.currency);
  const from = shown(account.openingBalance);
  const to = shown(account.openingBalance + openingChange);
  return `On ${shortDate(account.openingDate)}: ${from} → ${to}. Not spending or income.`;
}

/**
 * The first live month still open between the account's latest actual balance (its opening month
 * without one) and the date's month: money missing since then may belong to it. Null when there
 * is none, or for an account that was never checked (the sheet asks instead).
 */
export function firstOpenMonth(
  account: Pick<Account, 'openingDate'>,
  at: Pick<AccountBalanceAt, 'date' | 'month' | 'anchor' | 'neverChecked'>,
  months: readonly Pick<MonthListItem, 'month' | 'status' | 'kind'>[],
): string | null {
  if (at.month !== 'open' || at.neverChecked) return null;
  const from = monthOf(account.openingDate);
  const open = months
    .filter((m) => m.status === 'open' && m.kind === 'full' && m.month < monthOf(at.date))
    .filter((m) => m.month >= from && (!at.anchor || m.month > at.anchor.month))
    .map((m) => m.month);
  return open.sort()[0] ?? null;
}
