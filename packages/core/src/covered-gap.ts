/**
 * A month's gap that a later adjustment already covers (SPEC §6.4, v0.58).
 *
 * Money missing in December can be recorded in January first: a balance reset, or January's own
 * gap, measures everything since the account's latest actual balance, and while December was open
 * that was November's. December's close then finds the same money again. Recording it there too
 * would count it twice; moving its part out of the later entry counts it once, in its own month,
 * and leaves the balance after the entry's day as it is.
 *
 * `coveredGap` decides, for the month's page (what is said and offered) and for the API (what is
 * done). Amounts are in the account's currency.
 */

/** The notes of gaps recorded at a month's close start with these (`gapNote`). */
const MONTH_END = ['Month-end gap', 'Month-end value'] as const;

/** The note of a gap recorded in the month close: "Month-end gap, December 2026: ‹reason›". */
export const gapNote = (inTotalCash: boolean, monthLabel: string, reason?: string | null) =>
  `${MONTH_END[inTotalCash ? 0 : 1]}, ${monthLabel}${reason ? `: ${reason}` : ''}`;

export interface LaterAdjustment {
  id: string;
  date: string;
  /** Signed effect on the account: money recorded as spent is negative. */
  effect: number;
  note: string | null;
}

export interface CoveredGap {
  accountId: string;
  entry: LaterAdjustment & {
    /** Recorded at a month's close; otherwise by a balance reset. */
    monthEnd: boolean;
    /** Its month is locked, so it can't be moved. */
    locked: boolean;
  };
  /** The entry's effect once the gap is moved out of it, or null when it doesn't hold the gap. */
  remaining: number | null;
}

/**
 * The later entry that already holds the account's gap in a month, or null when recording the gap
 * is right. `ledger` is the account's balance in the app at the month's end, from its opening
 * balance.
 *
 * After recording the gap, the ledger should be the actual balance. Where it already is, the reset
 * came after the month's actual balance and corrected the start by the gap, so nothing covers it.
 * Where they differ by exactly the gap, the entry after the month includes it. Where an earlier
 * month still differs too, a reset includes both, since it leaves no difference behind; a gap
 * recorded at a later close says nothing about it.
 */
export function coveredGap(input: {
  accountId: string;
  gap: number;
  ledger: number;
  actual: number;
  /** The account's adjustments after the month, in any order. */
  later: readonly (LaterAdjustment & { locked: boolean })[];
}): CoveredGap | null {
  const { accountId, gap, ledger, actual, later } = input;
  if (gap === 0 || ledger === actual) return null;
  const [first] = [...later].sort((a, b) => a.date.localeCompare(b.date));
  if (!first) return null;
  const monthEnd = MONTH_END.some((start) => first.note?.startsWith(`${start}, `));
  const exact = ledger - actual === gap;
  if (!exact && monthEnd) return null;
  const { id, date, effect, note, locked } = first;
  const remaining = effect + gap;
  const holds = exact && (remaining === 0 || Math.sign(remaining) === Math.sign(effect));
  return {
    accountId,
    entry: { id, date, effect, note, monthEnd, locked },
    // Within the entry: same sign, and no larger. A gap of the other sign would make it grow.
    remaining: holds && Math.sign(effect) === -Math.sign(gap) ? remaining : null,
  };
}

/** The entry's reason, without the prefix of a gap recorded at a close. */
export function entryReason(entry: Pick<CoveredGap['entry'], 'note' | 'monthEnd'>): string | null {
  if (!entry.monthEnd) return entry.note;
  const at = entry.note!.indexOf(': ');
  return at < 0 ? null : entry.note!.slice(at + 2);
}
