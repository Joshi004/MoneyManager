/**
 * The month-close checklist's helpers (SPEC §6.4 v0.45, UX_PLAN U14): what a balance row's input
 * means, the difference shown while typing, what is left, the section a link opens, Find it.
 */
import {
  CLOSE_SECTIONS,
  evaluateAmount,
  lastDayOfMonth,
  monthOf,
  toDecimalString,
  type CloseProgress,
  type CloseSection,
  type CoveredGap,
  type TallyAccountRow,
  type Transaction,
} from '@mm/core';
import { owedBalanceText } from './accounts';
import { monthLabel, monthName, monthShortName, shortDate } from './dates';
import { rowParts } from './transaction-row';

type Money = (minor: number, currency: string) => string;
type BalanceRow = Pick<TallyAccountRow, 'type' | 'currency'>;

/** A credit card is asked for its outstanding amount, as a positive figure (decision 6). */
export const isCardRow = (row: Pick<TallyAccountRow, 'type'>) => row.type === 'credit_card';

/**
 * What a balance input means, as the account's balance in minor units: the balance itself, or for
 * a card the outstanding amount (saved negative; a typed minus means the card is in credit).
 * Grouping, a leading sign and a small sum ("120+45") are accepted; zero is a valid balance.
 */
export function actualFromInput(
  row: BalanceRow,
  text: string,
): { ok: true; actual: number } | { ok: false; error: string } {
  const parsed = evaluateAmount(text, row.currency, { allowNegative: true, allowZero: true });
  if (!parsed.ok) return parsed;
  // `0 - x`, so a zero outstanding is never −0.
  return { ok: true, actual: isCardRow(row) ? 0 - parsed.minor : parsed.minor };
}

/** A saved balance as the input shows it (a card's outstanding positive): "1234.50". */
export function inputFromActual(row: BalanceRow, actual: number): string {
  return toDecimalString(isCardRow(row) ? 0 - actual : actual, row.currency);
}

/** The figure a row shows as expected: the balance, or a card's outstanding amount. */
export function shownBalance(row: BalanceRow, balance: number): number {
  return isCardRow(row) ? 0 - balance : balance;
}

/** A saved balance in words: an Owed one says who owes ("Owes you AED 4,000.00", "Settled"). */
export function balanceText(row: BalanceRow, balance: number, money: Money): string {
  return row.type === 'lent'
    ? owedBalanceText(balance, row.currency, money)
    : money(shownBalance(row, balance), row.currency);
}

/**
 * The checklist's balance rows, those that need (or have) an actual balance: open at the month's
 * end, or already entered. The Owed ones come last: they are filled in (SPEC §6.4, v0.63).
 */
export function balanceRows(rows: readonly TallyAccountRow[]): TallyAccountRow[] {
  const shown = rows.filter((r) => r.openAtMonthEnd || r.actual !== null);
  return [...shown.filter((r) => r.type !== 'lent'), ...shown.filter((r) => r.type === 'lent')];
}

/**
 * An Owed balance's last entry up to the month's end, as its page shows it: "Last: 5 Dec · Rent ·
 * −AED 2,000.00", so a month's rent that was never taken is noticed. The year only when it isn't
 * the month's.
 */
export function lastEntryText(
  entry: Transaction | undefined,
  { balanceId, month }: { balanceId: string; month: string },
  names: Pick<Parameters<typeof rowParts>[1], 'accounts' | 'categories'>,
  money: Money,
): string {
  if (!entry) return 'No entries yet';
  const row = rowParts(entry, { ...names, instrument: undefined, pageAccountId: balanceId });
  const amount = row.amount ? `${row.sign}${money(row.amount.minor, row.amount.currency)}` : '?';
  const day =
    entry.date.slice(0, 4) === month.slice(0, 4)
      ? `${Number(entry.date.slice(8))} ${monthShortName(entry.date)}`
      : shortDate(entry.date);
  return `Last: ${day} · ${row.title} · ${amount}`;
}

/**
 * The difference between the expected balance and an actual one, as words: "Matches", "₹450
 * unaccounted", "₹300 more than expected"; an `other` account's is its change in value ("value
 * up ₹12,000" / "value down ₹2,000"). In the account's currency.
 */
export function differenceText(
  row: Pick<TallyAccountRow, 'expected' | 'currency' | 'inTotalCash'>,
  actual: number,
  money: Money,
): string {
  const gap = row.expected - actual;
  if (gap === 0) return 'Matches';
  const amount = money(Math.abs(gap), row.currency);
  if (!row.inTotalCash) return gap < 0 ? `value up ${amount}` : `value down ${amount}`;
  return gap > 0 ? `${amount} unaccounted` : `${amount} more than expected`;
}

/**
 * A gap that a later entry already covers (SPEC §6.4, v0.58), in words: what covers it, and what
 * moving it does, or why it can't be moved and what to do instead.
 */
export function coveredText(
  { entry, remaining }: CoveredGap,
  row: Pick<TallyAccountRow, 'unaccounted' | 'currency' | 'inTotalCash'>,
  month: string,
  money: Money,
): string {
  const what = entry.monthEnd
    ? 'the gap recorded'
    : row.inTotalCash
      ? 'the balance reset'
      : 'the value update';
  const by = `${what} on ${shortDate(entry.date)}`;
  const size = money(Math.abs(entry.effect), row.currency);
  const here = monthName(month);
  if (remaining === null) {
    return `${by[0]!.toUpperCase()}${by.slice(1)} (${size}) already includes this month, so recording this gap would count money twice. ${
      entry.locked ? `Unlock ${monthLabel(monthOf(entry.date))}, delete` : 'Delete'
    } that entry first, then record the gap here and reset the balance again.`;
  }
  const covered = `Already covered by ${by} (${size}).`;
  if (entry.locked) {
    return `${covered} ${monthLabel(monthOf(entry.date))} is locked: unlock it to move this part to ${here}.`;
  }
  return remaining === 0
    ? `${covered} Move it here, so it counts once, in ${here}.`
    : `${covered} Move this part here, so it counts once: ${money(Math.abs(remaining), row.currency)} stays on ${shortDate(entry.date)}.`;
}

/** Import statement for an account, to close a month with it. */
export const importHref = (month: string, accountId: string) =>
  `/statements?${new URLSearchParams({ accountId, month }).toString()}`;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function andList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/**
 * What's left before Lock, in words: "2 balances, 1 price and 1 gap left". Empty when nothing
 * is left.
 */
export function remainingText(p: CloseProgress): string {
  const parts: string[] = [];
  const balances = p.balances.total - p.balances.done;
  if (balances > 0) parts.push(plural(balances, 'balance'));
  if (p.rates.missing.length > 0) parts.push(plural(p.rates.missing.length, 'rate'));
  if (p.prices.missing.length > 0) parts.push(plural(p.prices.missing.length, 'price'));
  if (p.gaps.open > 0) parts.push(plural(p.gaps.open, 'gap'));
  if (p.unconverted > 0) parts.push(plural(p.unconverted, 'foreign transaction') + ' to convert');
  return parts.length === 0 ? '' : `${andList(parts)} left`;
}

/**
 * The section a link opens: `?section=`, else the old wizard's `?step=` (balances → Balances,
 * review and lock → Gaps); null for none.
 */
export function sectionFromParams(params: URLSearchParams): CloseSection | null {
  const section = params.get('section');
  if (section && (CLOSE_SECTIONS as readonly string[]).includes(section)) {
    return section as CloseSection;
  }
  switch (params.get('step')) {
    case 'balances':
      return 'balances';
    case 'review':
    case 'lock':
      return 'gaps';
    default:
      return null;
  }
}

/** The checklist's own URL, at a section. */
export function closeHref(month: string, section?: CloseSection): string {
  return `/months/${month}/close${section ? `?section=${section}` : ''}`;
}

/** Find it: Add for the account, dated the month's last day, back to the checklist's Gaps. */
export function findItHref(month: string, accountId: string): string {
  const q = new URLSearchParams({
    accountId,
    date: lastDayOfMonth(month),
    returnTo: closeHref(month, 'gaps'),
  });
  return `/add?${q.toString()}`;
}

/** The element id of a checklist section (the progress bar's links scroll to it). */
export const sectionId = (section: CloseSection) => `close-${section}`;

export interface ProgressItem {
  section: CloseSection;
  label: string;
  /** "7/9" for counted sections; Gaps: the number left to explain, empty when none. */
  count: string;
  done: boolean;
  /** The state in words, for screen readers: "7 of 9 done", "1 to explain". */
  status: string;
}

/**
 * The progress bar's items (UX_PLAN U14.2): Balances, Rates and Prices (only when the month
 * has foreign accounts or holdings) and Gaps (always; foreign transactions without a base
 * amount count as one more thing to explain).
 */
export function progressItems(p: CloseProgress): ProgressItem[] {
  const counted = (
    section: CloseSection,
    label: string,
    { done, total }: { done: number; total: number },
  ): ProgressItem => ({
    section,
    label,
    count: `${done}/${total}`,
    done: done === total,
    status: `${done} of ${total} done`,
  });
  const items = [counted('balances', 'Balances', p.balances)];
  if (p.rates.total > 0) items.push(counted('rates', 'Rates', p.rates));
  if (p.prices.total > 0) items.push(counted('prices', 'Prices', p.prices));
  const open = p.gaps.open + (p.unconverted > 0 ? 1 : 0);
  items.push({
    section: 'gaps',
    label: 'Gaps',
    count: open > 0 ? String(open) : '',
    done: open === 0,
    status: open > 0 ? `${open} to explain` : 'nothing to explain',
  });
  return items;
}
