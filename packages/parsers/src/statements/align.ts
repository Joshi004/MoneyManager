// Explain the difference between the bank's balance and the app's (SPEC §6.8 "Balance"). The
// lines and what stays unexplained always add up to the difference.

import { lastDayOfMonth, transactionEffect } from '@mm/core';
import type { Align, AlignLine, AlignLineKind, ComparePointOf, StatementBalanceOn } from './types';

export const comparePointOf: ComparePointOf = ({ to, closing, asOf }) =>
  asOf && asOf.date > to
    ? { date: asOf.date, balance: asOf.balance, source: 'as_of' }
    : { date: to, balance: closing, source: 'closing' };

const dayBefore = (date: string) =>
  new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

export const statementBalanceOn: StatementBalanceOn = ({ from, to, opening, rows }, date) => {
  if (date < dayBefore(from) || date > to) return null;
  return rows.reduce((sum, r) => (r.date <= date ? sum + r.amount : sum), opening);
};

const KINDS: readonly AlignLineKind[] = [
  'rows_to_add',
  'amounts_to_correct',
  'app_only',
  'dated_later',
  'starting_balance',
  'sheet_balance',
  'after_period',
];

export const align: Align = ({
  statement,
  account,
  reconciliation,
  balance,
  endLedger,
  ledger,
  selected,
}) => {
  const point = comparePointOf(statement);
  const byId = new Map(ledger.map((t) => [t.id, t]));
  const totals = new Map(KINDS.map((kind) => [kind, { amount: 0, count: 0 }]));
  const anchorEnd = balance.anchor ? lastDayOfMonth(balance.anchor.month) : null;
  /** What the lines change in the ledger at the anchor's month end, so in the starting offset. */
  let beforeAnchor = 0;
  /** `date`: when the ledger has it, or would have it. */
  const add = (kind: AlignLineKind, amount: number, date: string | null) => {
    const total = totals.get(kind)!;
    total.amount += amount;
    total.count += 1;
    if (anchorEnd !== null && date !== null && date <= anchorEnd) beforeAnchor += amount;
  };

  let afterAdding = balance.ledger;
  /** Of the app's transactions after the period, those that are one of its rows. */
  let ownAfter = 0;
  for (const r of reconciliation.rows) {
    const t = 'transactionId' in r && r.transactionId ? byId.get(r.transactionId) : undefined;
    /** The app has the transaction, but after the compared day. */
    const later = t !== undefined && t.date > point.date;
    if (t && !later && t.date > statement.to) ownAfter += transactionEffect(t, account.id);
    const { amount } = r.row;
    const ticked = selected.has(r.row.key);
    switch (r.state) {
      case 'new':
      case 'inbox':
        add('rows_to_add', amount, r.draft.date);
        if (ticked) afterAdding += amount;
        break;
      case 'possible':
        // Shown as a row to add with its transaction not on the statement: together zero, since
        // they are probably one payment.
        add('rows_to_add', amount, r.draft.date);
        if (!later) add('app_only', -amount, t?.date ?? null);
        if (ticked) afterAdding += amount;
        break;
      case 'other_side':
        add('rows_to_add', amount, t?.date ?? r.row.date);
        if (ticked) afterAdding += amount;
        break;
      case 'estimate':
        add('amounts_to_correct', amount - r.appAmount, t?.date ?? null);
        if (later) add('dated_later', r.appAmount, null);
        if (ticked && !later) afterAdding += amount - r.appAmount;
        break;
      case 'matched':
      case 'closed': {
        const effect = later ? transactionEffect(t, account.id) : 0;
        if (effect !== 0) add('dated_later', effect, null);
        break;
      }
    }
  }
  for (const t of reconciliation.appOnly)
    if (t.date <= point.date) add('app_only', -t.effect, t.date);

  const start = -balance.startOffset - beforeAnchor;
  totals.set('starting_balance', { amount: start, count: 0 });

  const sheet = balance.neverChecked ? balance.sheet : null;
  const bankThen = sheet && statementBalanceOn(statement, lastDayOfMonth(sheet.month));
  const wrongSheet = sheet && bankThen !== null ? bankThen - sheet.balance : 0;
  totals.set('sheet_balance', { amount: wrongSheet, count: 0 });

  const inApp = endLedger === null ? 0 : balance.ledger - endLedger - ownAfter;
  const afterPeriod = endLedger === null ? 0 : point.balance - statement.closing - inApp;
  totals.set('after_period', { amount: afterPeriod, count: 0 });

  const lines: AlignLine[] = KINDS.map((kind) => ({ kind, ...totals.get(kind)! })).filter(
    (l) => l.amount !== 0,
  );
  const difference = point.balance - balance.ledger;
  const unexplained = difference - lines.reduce((sum, l) => sum + l.amount, 0);
  return {
    point,
    app: balance.ledger,
    difference,
    lines,
    unexplained,
    afterAdding,
    resetTo: balance.ledger + start + wrongSheet + unexplained,
    unsettledBefore: beforeAnchor !== 0,
    mayPostCount: reconciliation.appOnly.filter((t) => t.mayPostLater).length,
  };
};
