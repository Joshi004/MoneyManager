// Transaction-level deduplication (SPEC §6.7, v0.47): a transaction about to be recorded that the
// ledger may already hold. The Inbox marks an item with matches (mergeCandidates in @mm/parsers) and
// asks before confirming it (v0.62); manual Add points them out above Save (§6.2).

import type { Transaction } from './schemas';

const DAY = 86_400_000;

/** How many days apart two records of one transaction may be dated. */
export const DUPLICATE_WINDOW_DAYS = 2;

/** What is about to be recorded: an Inbox item's draft, or the Add form. */
export interface DuplicateDraft {
  date: string;
  /** In the account's currency; null when not known yet (nothing matches on amount then). */
  amount: number | null;
  accountId: string | null;
  counterAccountId: string | null;
  /** The bank's reference number (the Inbox); the form has none. */
  refNo?: string | null;
}

export type DuplicateCandidate = Pick<
  Transaction,
  'id' | 'date' | 'accountId' | 'counterAccountId' | 'amount' | 'refNo'
> &
  Partial<Pick<Transaction, 'partOfId'>>;

const letters = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
const dayMs = (date: string) => Date.parse(`${date}T00:00:00Z`);

/**
 * Existing transactions the draft may already be (SPEC §6.7): the same reference number (6+
 * characters), else the same amount, the same account on either side and a date within ±2 days.
 * In the order given. A linked entry (an owed part) is never one: its payment is (SPEC v0.63).
 */
export function possibleDuplicates<T extends DuplicateCandidate>(
  draft: DuplicateDraft,
  transactions: readonly T[],
): T[] {
  const d = draft;
  const ref = letters(d.refNo);
  const day = dayMs(d.date);
  return transactions.filter((t) => {
    if (t.partOfId) return false;
    if (ref.length >= 6 && letters(t.refNo) === ref) return true;
    if (d.amount === null || t.amount !== d.amount) return false;
    const accounts = [t.accountId, t.counterAccountId];
    const sameAccount =
      (d.accountId && accounts.includes(d.accountId)) ||
      (d.counterAccountId && accounts.includes(d.counterAccountId));
    return Boolean(sameAccount) && Math.abs(dayMs(t.date) - day) <= DUPLICATE_WINDOW_DAYS * DAY;
  });
}

/** The dates to fetch to look for duplicates of one or more dates: ±2 days around them, inclusive. */
export function duplicateWindow(...dates: [string, ...string[]]): { from: string; to: string } {
  const days = dates.map(dayMs);
  const shift = (day: number, by: number) => new Date(day + by * DAY).toISOString().slice(0, 10);
  return {
    from: shift(Math.min(...days), -DUPLICATE_WINDOW_DAYS),
    to: shift(Math.max(...days), DUPLICATE_WINDOW_DAYS),
  };
}

/** Matches by how many days they are from `date`, the closest first (stable among equals). */
export function closestFirst<T extends Pick<Transaction, 'date'>>(
  date: string,
  matches: readonly T[],
): T[] {
  const day = dayMs(date);
  return matches
    .map((t, i) => ({ t, i, gap: Math.abs(dayMs(t.date) - day) }))
    .sort((a, b) => a.gap - b.gap || a.i - b.i)
    .map((x) => x.t);
}
