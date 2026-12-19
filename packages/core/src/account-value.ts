/**
 * Update value (SPEC §6.1, v0.21; PLAN 8.7a): when an account's balance in the app is wrong, the
 * owner sets the right one with a reason, and the difference is recorded as one adjustment, like
 * a month-end gap (§6.4).
 */
import { UNACCOUNTED_ID, VALUE_CHANGE_ID } from './categories';
import { validationError } from './errors';
import type { AccountType } from './schemas';
import { gapAdjustment, isTotalCashType } from './tally';

/**
 * The category of a balance adjustment: "Unaccounted" on a Total Cash account (money that went
 * unrecorded), "Value change" on an `other` account (its value moved: neither income nor
 * spending).
 */
export function adjustmentCategoryId(type: AccountType): string {
  return isTotalCashType(type) ? UNACCOUNTED_ID : VALUE_CHANGE_ID;
}

export interface ValueUpdate {
  type: 'expense' | 'income';
  /** Positive, in the account's currency. */
  amount: number;
  categoryId: string;
}

/** What Update value records to take an account from `current` to `target` (account currency). */
export function valueUpdate(
  accountType: AccountType,
  current: number,
  target: number,
): ValueUpdate {
  const adjustment = gapAdjustment(current - target);
  if (!adjustment) throw validationError('The account already has this balance', 'balance');
  return { ...adjustment, categoryId: adjustmentCategoryId(accountType) };
}
