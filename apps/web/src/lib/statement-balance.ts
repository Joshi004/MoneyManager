/**
 * The statement review's balance card (SPEC §6.8 "Balance", Phase 11g), without its screen: the
 * sum from the app's balance to the bank's, what is left once the ticked rows are added, and what
 * to do about it. Every figure is as the account shows it: a card's as outstanding amounts.
 *
 * Imports `@mm/parsers/statements`, so only the lazy /statements page may import this file.
 */
import {
  addMonths,
  currentMonth,
  lastDayOfMonth,
  monthOf,
  type AccountBalanceAt,
  type MonthListItem,
} from '@mm/core';
import {
  align,
  comparePointOf,
  statementBalanceOn,
  type AlignLineKind,
  type ParsedStatement,
} from '@mm/parsers/statements';
import { monthLabel, monthName, shortDate } from './dates';
import { shownBalance } from './month-close';
import { forAlign, type Review, type ReviewView } from './statements';

type Money = (minor: number, currency: string) => string;

/** What the card says to do. `reset` is the only one with Reset balance. */
export type BalanceAdvice =
  /** Nothing is off. */
  | { kind: 'match' }
  /** The rows and transactions listed explain everything that is left (nothing is, at 0). */
  | { kind: 'explained'; matchesOnce: number | null }
  /** Rows are ticked: a reset now would record them as unaccounted too. */
  | { kind: 'add_first' }
  /** An earlier month's gap or rows come first. */
  | { kind: 'close_first'; month: string }
  | { kind: 'locked'; month: string }
  /** No live month checked the account, and the file ends before the cash sheet's figure. */
  | { kind: 'ends_early'; ends: string; sheetDay: string }
  /** An earlier unaccounted entry has exactly the unexplained amount. */
  | { kind: 'entry'; entry: UnaccountedEntry }
  /** `target` is signed, for the sheet; `other`: it isn't the bank's balance. */
  | {
      kind: 'reset';
      target: number;
      other: boolean;
      neverChecked: boolean;
      /** The cash sheet's figure for its last day, never checked in the app, and the bank's. */
      sheet: { day: string; had: number; bank: number | null } | null;
    };

type UnaccountedEntry = AccountBalanceAt['adjustments'][number];

export interface BalanceSummary {
  date: string;
  app: number;
  bank: number;
  /** They add up: `app` + every line = `bank`. */
  lines: { kind: AlignLineKind | 'unexplained'; label: string; amount: number }[];
  /** With the ticked rows added; null when none is ticked. */
  afterAdding: number | null;
  /** The bank's balance less the app's, once the ticked rows are added. */
  left: number;
  /** Transactions after the day, which stay on top (those listed as `dated_later` aside). */
  later: number;
  /** Rows To check with a possible match, not decided: counted as that transaction. */
  undecided: number;
  /** The last closed month's balance isn't the bank's on that day. */
  closedDifferently: { month: string; closed: number; bank: number } | null;
  /** An unaccounted entry that may be one of the rows, though the amounts differ. */
  maybeEntry: UnaccountedEntry | null;
  advice: BalanceAdvice;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function lineLabel(
  kind: AlignLineKind,
  count: number,
  sheet: AccountBalanceAt['sheet'],
  ends: string,
): string {
  switch (kind) {
    case 'rows_to_add':
      return `${plural(count, 'row', 'rows')} not in the app yet`;
    case 'amounts_to_correct':
      return `${plural(count, 'amount', 'amounts')} to correct`;
    case 'app_only':
      return `${count} in the app, not on the statement`;
    case 'dated_later':
      return `${count} in the app on a later day`;
    case 'starting_balance':
      return 'Starting balance is off';
    case 'sheet_balance':
      return `The cash sheet’s ${sheet ? `${monthName(sheet.month)} ` : ''}balance was off`;
    case 'after_period':
      return `After ${shortDate(ends)}, not on this file`;
  }
}

/**
 * The card's figures, or null when there is nothing sensible to compare: a day in an imported
 * month or before the account starts (its figures are the sheet's), or a hidden balance.
 */
export function balanceSummary(
  review: Review,
  view: ReviewView,
  balance: AccountBalanceAt,
  /** The app's balance on the file's last day, when the bank's is for a later one. */
  endLedger: number | null = null,
): BalanceSummary | null {
  const { statement, account } = review;
  const point = comparePointOf(statement);
  if (account.hideBalance || balance.month === 'imported' || point.date < account.openingDate) {
    return null;
  }
  const given = forAlign(review, view);
  const got = align({
    statement,
    account,
    balance,
    endLedger,
    ledger: [...review.ledger.values()],
    ...given,
  });
  const shown = (minor: number) => shownBalance(account, minor);
  const ticked = given.selected.size > 0;
  const amountOf = (kind: AlignLineKind) => got.lines.find((l) => l.kind === kind)?.amount ?? 0;
  const starting = amountOf('starting_balance');
  // The cash sheet's figure, while no live month has checked the account (SPEC v0.59).
  const sheet = balance.neverChecked ? balance.sheet : null;
  const sheetDay = sheet && lastDayOfMonth(sheet.month);
  const left = point.balance - got.afterAdding;
  const only = (kind: AlignLineKind) => got.lines.every((l) => l.kind === kind);

  const lines: BalanceSummary['lines'] = got.lines.map((l) => ({
    kind: l.kind,
    label: lineLabel(l.kind, l.count, sheet, statement.to),
    amount: shown(l.amount),
  }));
  if (got.unexplained !== 0) {
    lines.push({ kind: 'unexplained', label: 'Not explained', amount: shown(got.unexplained) });
  }

  // Money recorded as unaccounted before, which the rows of this statement may be.
  const opposite = balance.adjustments.filter(
    (a) => got.unexplained !== 0 && Math.sign(a.effect) === -Math.sign(got.unexplained),
  );
  const exact = opposite.find((a) => a.effect === -got.unexplained);

  let advice: BalanceAdvice;
  if (lines.length === 0 && left === 0) advice = { kind: 'match' };
  else if (starting === 0 && got.unexplained === 0 && amountOf('sheet_balance') === 0) {
    const allPost =
      only('app_only') && got.lines.every((l) => l.count === got.mayPostCount) && left !== 0;
    advice = { kind: 'explained', matchesOnce: allPost ? got.mayPostCount : null };
  } else if (balance.month === 'locked') advice = { kind: 'locked', month: monthOf(point.date) };
  else if (starting !== 0 && balance.openingBlockedBy)
    advice = { kind: 'close_first', month: balance.openingBlockedBy };
  else if (got.unsettledBefore) advice = { kind: 'close_first', month: balance.anchor!.month };
  else if (starting === 0 && exact) advice = { kind: 'entry', entry: exact };
  else if (sheetDay && statement.to < sheetDay && got.unexplained !== 0)
    advice = { kind: 'ends_early', ends: statement.to, sheetDay };
  else if (ticked) advice = { kind: 'add_first' };
  else
    advice = {
      kind: 'reset',
      target: got.resetTo,
      other: got.resetTo !== point.balance,
      neverChecked: balance.neverChecked,
      sheet:
        sheet && sheetDay
          ? {
              day: sheetDay,
              had: sheet.balance,
              bank: statementBalanceOn(statement, sheetDay),
            }
          : null,
    };

  const { anchor } = balance;
  const then = anchor ? statementBalanceOn(statement, lastDayOfMonth(anchor.month)) : null;
  const closedDifferently =
    !sheet && anchor && then !== null && then !== anchor.balance && got.unexplained !== 0
      ? { month: anchor.month, closed: shown(anchor.balance), bank: shown(then) }
      : null;
  const matchedLater = got.lines.find((l) => l.kind === 'dated_later')?.count ?? 0;
  return {
    date: point.date,
    app: shown(got.app),
    bank: shown(point.balance),
    lines,
    afterAdding: ticked ? shown(got.afterAdding) : null,
    left: shown(left),
    later: Math.max(0, balance.laterCount - matchedLater),
    undecided: view.toCheck.filter((v) => v.r.state === 'possible' && !v.decision).length,
    closedDifferently,
    maybeEntry: advice.kind === 'entry' ? null : (opposite[0] ?? null),
    advice,
  };
}

/** "₹300 more than the bank", "the same as the bank": the app's side, once the rows are added. */
export function leftText(left: number, currency: string, money: Money): string {
  if (left === 0) return 'the same as the bank';
  return `${money(Math.abs(left), currency)} ${left > 0 ? 'less' : 'more'} than the bank`;
}

/** The advice in words. */
export function adviceText(
  s: Pick<BalanceSummary, 'advice' | 'left' | 'date' | 'lines'>,
  account: Pick<Review['account'], 'type' | 'currency'>,
  money: Money,
): string {
  const { advice } = s;
  switch (advice.kind) {
    case 'match':
      return '';
    case 'explained':
      if (s.left === 0) return 'Nothing is missing.';
      if (s.lines.every((l) => l.kind === 'after_period'))
        return 'The app matches this file. What moved after it comes with the next statement.';
      return advice.matchesOnce === null
        ? 'Every part of the difference is listed above, so there is nothing to reset.'
        : `It matches once ${advice.matchesOnce === 1 ? 'the recent payment posts' : `the ${advice.matchesOnce} recent payments post`}.`;
    case 'add_first':
      return 'Add the ticked rows first. Then you can reset what is left.';
    case 'close_first':
      return `First settle ${monthLabel(advice.month)} in its month close: record its gap there, then compare again.`;
    case 'locked':
      return `${monthLabel(advice.month)} is locked, so its balance can’t be reset.`;
    case 'ends_early':
      return `This file ends on ${shortDate(advice.ends)}, so it can’t tell whether the cash sheet’s balance on ${shortDate(advice.sheetDay)} was right. Use a file that includes that day.`;
    case 'entry': {
      const { effect, date } = advice.entry;
      return `${money(Math.abs(effect), account.currency)} was recorded as unaccounted on ${shortDate(date)}. The rows of this statement seem to be that money: delete that entry, so it isn’t counted twice.`;
    }
    case 'reset': {
      const target = money(shownBalance(account, advice.target), account.currency);
      const sets = `Reset balance sets ${target} on ${shortDate(s.date)}${
        advice.other ? ', the bank’s balance without the rows and payments listed above' : ''
      }.`;
      if (advice.sheet) {
        const { day, had, bank } = advice.sheet;
        const shown = (minor: number) => money(shownBalance(account, minor), account.currency);
        const why =
          bank === null
            ? `No month in the app has checked this account yet, so the cash sheet’s ${shown(had)} on ${shortDate(day)} may be what is off.`
            : bank === had
              ? `The cash sheet’s ${shown(had)} on ${shortDate(day)} is the bank’s, too.`
              : `The cash sheet had ${shown(had)} on ${shortDate(day)}, the bank ${shown(bank)}. That is from before the app’s first month, so it isn’t spending or income: correct the starting balance.`;
        return `${why} ${sets}`;
      }
      return advice.neverChecked
        ? `This account was never checked, so its starting balance may be what is off. ${sets}`
        : sets;
    }
  }
}

/** The reason Reset balance is opened with. */
export const resetReason = (date: string) => `Balance per statement, ${shortDate(date)}`;

/**
 * The ended, open live months whose last day the statement covers, oldest first, with the bank's
 * balance on that day (signed): each can take it as its closing balance (SPEC §6.4).
 */
export function closingBalances(
  statement: ParsedStatement,
  account: { openingDate: string },
  months: readonly Pick<MonthListItem, 'month' | 'status' | 'kind'>[],
  now: string = currentMonth(),
): { month: string; balance: number }[] {
  const closed = new Set(
    months.filter((m) => m.status === 'locked' || m.kind === 'snapshot_only').map((m) => m.month),
  );
  const out: { month: string; balance: number }[] = [];
  for (
    let m = monthOf(statement.from);
    m <= monthOf(statement.to) && m < now;
    m = addMonths(m, 1)
  ) {
    const last = lastDayOfMonth(m);
    if (last < statement.from || last > statement.to || last < account.openingDate) continue;
    if (!closed.has(m)) out.push({ month: m, balance: statementBalanceOn(statement, last)! });
  }
  return out;
}
