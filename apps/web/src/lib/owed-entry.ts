/**
 * What is sent when the form's payment is saved as something else (SPEC §6.2 *Owed*, Phase 15): an
 * income that is all paid back, a repayment with an income in it, and where their errors belong.
 * Loaded with the form's Owed chunk: neither exists without it.
 */
import type { TransactionCreate } from '@mm/core';
import type { SavedAs } from './owed-form';

type Body = Omit<TransactionCreate, 'newOwed'>;

/** An income that is all paid back, as the transfer it is. */
export function repaidEntry<B extends Body>(body: B, balanceId: string): B {
  const foreign = body.originalAmount != null;
  return {
    ...body,
    type: 'transfer',
    accountId: balanceId,
    counterAccountId: body.accountId,
    amount: foreign ? body.originalAmount! : body.amount,
    counterAmount: foreign ? body.amount : null,
    originalAmount: null,
    originalCurrency: null,
    amountIsEstimate: false,
    categoryId: null,
    merchant: null,
    part: null,
  };
}

/** A repayment with an income in it: the income, with what they owed as its part. */
export function splitEntry<B extends Body>(
  body: B,
  part: { id: string; amount: number; currency: string },
  categoryId: string | null,
): B {
  const received = body.counterAmount ?? null;
  return {
    ...body,
    type: 'income',
    accountId: body.counterAccountId!,
    counterAccountId: null,
    counterAmount: null,
    amount: received ?? body.amount,
    originalAmount: received === null ? null : body.amount,
    originalCurrency: received === null ? null : part.currency,
    categoryId,
    part: { id: part.id, accountId: body.accountId, amount: part.amount, note: null },
  };
}

/** The form's field for an error about what was sent, when that isn't what the form shows. */
export function fieldInForm(field: string, savedAs: SavedAs, hasPart: boolean): string {
  const who = hasPart || savedAs !== 'asEntered' ? 'who' : 'counterAccountId';
  const sent = field === 'newOwed' ? who : field;
  const moved: Record<SavedAs, Record<string, string>> = {
    asEntered: { who: 'part.accountId' },
    repaid: {
      who: 'part.accountId',
      accountId: 'part.accountId',
      counterAccountId: 'accountId',
      amount: 'part.amount',
      counterAmount: 'amount',
    },
    split: {
      who: 'accountId',
      accountId: 'counterAccountId',
      'part.accountId': 'accountId',
      'part.amount': 'amount',
      originalAmount: 'amount',
      part: 'rest',
    },
  };
  return moved[savedAs][sent] ?? sent;
}
