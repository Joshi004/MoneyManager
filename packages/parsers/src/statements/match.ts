// Match a statement to the ledger and the pending Inbox items (SPEC §6.8 "Matching"). Everything
// is compared as its signed effect on the statement's account, and every tier pairs strictly one
// to one, so nothing is recorded twice and nothing missing is hidden: two equal purchases with
// one recorded give one matched row and one new one.

import {
  addMonths,
  countsTowardBalance,
  daysBetween,
  monthOf,
  statementRef,
  transactionEffect,
} from '@mm/core';
import type { InboxItem } from '../items';
import { otherSide } from './account';
import { drafter, missingFromDraft, monthStates } from './draft';
import type {
  LedgerTransaction,
  LedgerWindow,
  ParsedStatement,
  Reconcile,
  ReconciledRow,
  Reconciliation,
  StatementAccount,
  StatementRow,
} from './types';

/** Days between the row's dates and a transaction, by what else they share. */
const REFERENCE_DAYS = 10;
const NEAR_DAYS = 2;
const FAR_DAYS = 7;
/** How far an estimated amount may be from the bank's, in percent of it. */
const ESTIMATE_PERCENT = 6;
/** A transaction in the statement's last days (`to` and the 3 before) may post later. */
const LATE_DAYS = 3;

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export const ledgerWindow: LedgerWindow = ({ from, to }, months) => {
  const stateOf = monthStates(months);
  const imported = (month: string) => stateOf(`${month}-01`) === 'imported';
  let month = monthOf(from);
  while (month <= monthOf(to) && imported(month)) month = addMonths(month, 1);
  if (month > monthOf(to)) return null;
  let start = addDays(from, -REFERENCE_DAYS);
  while (imported(monthOf(start))) start = `${addMonths(monthOf(start), 1)}-01`;
  return { from: start, to: addDays(to, REFERENCE_DAYS) };
};

/**
 * The booking dates to load stored lines for (GET /api/statements/lines). Wider than the period:
 * a transaction near its edge may already be the match of a row in the statement before or after,
 * and then can't be the match of a row here.
 */
export const linesWindow = ({ from, to }: Pick<ParsedStatement, 'from' | 'to'>) => ({
  from: addDays(from, -2 * REFERENCE_DAYS),
  to: addDays(to, 2 * REFERENCE_DAYS),
});

/**
 * The matched rows to send as `match`: found now, with exactly the bank's amount and no stored
 * line. Every other matched row was handled by an earlier import and is only information.
 */
export const matchesToSend = (rows: Reconciliation['rows']) =>
  rows.filter(
    (r): r is Extract<ReconciledRow, { state: 'matched' }> =>
      r.state === 'matched' && r.by !== 'line',
  );

// ---------- One-to-one pairs ----------

interface Pair {
  row: number;
  other: number;
  cost: number;
}

/**
 * Pairs each row with at most one other and the reverse: the cheapest pairs first, then
 * augmenting paths, so that as many rows as possible are paired. Returns row → other.
 */
function assign(pairs: readonly Pair[]): Map<number, number> {
  const sorted = [...pairs].sort((a, b) => a.cost - b.cost || a.row - b.row || a.other - b.other);
  const options = new Map<number, number[]>();
  const otherOf = new Map<number, number>();
  const rowOf = new Map<number, number>();
  for (const { row, other } of sorted) {
    const list = options.get(row);
    if (list) list.push(other);
    else options.set(row, [other]);
    if (!otherOf.has(row) && !rowOf.has(other)) {
      otherOf.set(row, other);
      rowOf.set(other, row);
    }
  }
  const augment = (row: number, seen: Set<number>): boolean => {
    for (const other of options.get(row) ?? []) {
      if (seen.has(other)) continue;
      seen.add(other);
      const holder = rowOf.get(other);
      if (holder === undefined || augment(holder, seen)) {
        otherOf.set(row, other);
        rowOf.set(other, row);
        return true;
      }
    }
    return false;
  };
  for (const row of options.keys()) if (!otherOf.has(row)) augment(row, new Set());
  return otherOf;
}

// ---------- What a row is compared with ----------

/** A row's dates: booked, valued, spent. Oldest first. */
const datesOf = (row: StatementRow) =>
  [row.date, row.valueDate, row.purchaseDate].filter((d): d is string => d !== null).sort();

/** Days outside the row's earliest and latest date (0 between them). */
function daysOutside(row: StatementRow, date: string): number {
  const dates = datesOf(row);
  return Math.max(daysBetween(date, dates[0]!), daysBetween(dates.at(-1)!, date), 0);
}

const compact = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Whether the row's text has a word (4+ letters) of the merchant. */
function resembles(row: StatementRow, merchant: string | null): boolean {
  const text = compact(`${row.merchant ?? ''} ${row.party ?? ''} ${row.description}`);
  return (merchant ?? '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .some((word) => word.length >= 4 && text.includes(word));
}

/** Cheaper is likelier: the closest printed date first, then a merchant that fits. */
function costOf(row: StatementRow, date: string, merchant: string | null): number {
  const days = Math.min(...datesOf(row).map((d) => Math.abs(daysBetween(d, date))));
  return days * 10 + (resembles(row, merchant) ? 0 : 3);
}

/** A ledger transaction or an Inbox item, seen from the statement's account. */
interface Candidate {
  date: string;
  ref: string | null;
  merchant: string | null;
  /** Null when only the direction is known (an Inbox item in another currency). */
  effect: number | null;
}
interface TxnCandidate extends Candidate {
  t: LedgerTransaction;
  effect: number;
}
interface ItemCandidate extends Candidate {
  item: InboxItem;
}

const sameReference = (row: StatementRow, c: Candidate) =>
  c.effect === row.amount &&
  c.ref !== null &&
  row.refs.includes(c.ref) &&
  daysOutside(row, c.date) <= REFERENCE_DAYS;

/** What sort of reference it is: its letters in front and its length ("" + 12 for UPI). */
const kindOf = (ref: string) => {
  const prefix = /^[A-Z]*/.exec(ref)![0];
  return prefix || /^\d+$/.test(ref) ? `${prefix}:${ref.length}` : null;
};

/**
 * Whether the references prove two different payments: both have one of the same kind and none
 * agrees. Different kinds prove nothing: SMS and statements often print different ids.
 */
function conflicts(row: StatementRow, c: Candidate): boolean {
  if (c.ref === null || row.refs.includes(c.ref)) return false;
  const kind = kindOf(c.ref);
  return kind !== null && row.refs.some((ref) => kindOf(ref) === kind);
}

const sameEffect = (fromDays: number, toDays: number) => (row: StatementRow, c: Candidate) => {
  if (c.effect !== row.amount) return false;
  const days = daysOutside(row, c.date);
  return days >= fromDays && days <= toDays && !conflicts(row, c);
};
const conflictingEffect = (row: StatementRow, c: Candidate) =>
  c.effect === row.amount && daysOutside(row, c.date) <= FAR_DAYS && conflicts(row, c);

/** An item's effect on the account, null in a currency still to be converted; undefined: none. */
function itemEffect(item: InboxItem, account: StatementAccount): number | null | undefined {
  const d = item.draft;
  const effect = transactionEffect(
    {
      type: d.type,
      status: 'confirmed',
      deletedAt: null,
      date: d.date,
      accountId: d.accountId ?? '',
      counterAccountId: d.counterAccountId,
      amount: d.amount ?? 1,
      counterAmount: null,
    },
    account.id,
  );
  if (effect === 0) return undefined;
  return d.amount === null || d.currency !== account.currency ? null : effect;
}

export const reconcile: Reconcile = (input) => {
  const { statement, account, accounts } = input;
  const { rows } = statement;
  const stateOf = monthStates(input.months);
  const currencyOf = new Map(accounts.map((a) => [a.id, a.currency]));
  const drafts = drafter(input);

  // ---------- Closed months ----------
  const closed = rows.map((row) => {
    const state = stateOf(row.date);
    if (state === 'imported') return state;
    if (row.date < account.openingDate) return 'before_start';
    return state === 'locked' ? state : null;
  });
  const locked = (i: number) => closed[i] === 'locked';
  /** Rows still to be explained; those in a locked live month are matched for information. */
  const open = new Set<number>();
  rows.forEach((_, i) => {
    if (closed[i] === null || locked(i)) open.add(i);
  });

  const result = new Map<number, ReconciledRow>();
  const settle = (i: number, made: ReconciledRow, transactionId: string | null = null) => {
    const row = rows[i]!;
    result.set(
      i,
      locked(i)
        ? { state: 'closed', row, reason: 'locked', month: monthOf(row.date), transactionId }
        : made,
    );
    open.delete(i);
  };

  // ---------- Handled by an earlier import ----------
  // A transaction with a stored line never stands for another row: the server takes one line per
  // transaction and account, and a second row would be missing without a word.
  const byKey = new Map(rows.map((row, i) => [row.key, i]));
  const stored = input.lines.filter((l) => l.live);
  const linked = new Set(stored.map((l) => l.transactionId));
  /** Of those, the ones whose row the bank booked before this statement starts. */
  const bookedBefore = new Set<string>();
  const handled = (i: number, transactionId: string) =>
    settle(i, { state: 'matched', row: rows[i]!, transactionId, by: 'line' }, transactionId);
  const strays = stored.filter((line) => {
    const i = byKey.get(line.fingerprint);
    if (i !== undefined && open.has(i)) handled(i, line.transactionId);
    return i === undefined;
  });
  for (const { fingerprint, transactionId } of strays) {
    // The same row under another fingerprint (a newer parser may read its text differently): a
    // fingerprint starts with the booking date and the amount.
    const [date = '', amount] = fingerprint.split('|');
    const i = [...open].find((n) => rows[n]!.date === date && String(rows[n]!.amount) === amount);
    if (i !== undefined) handled(i, transactionId);
    else if (date < statement.from) bookedBefore.add(transactionId);
  }

  // ---------- The ledger ----------
  const counted = input.ledger.filter(
    (t) => countsTowardBalance(t) && !t.isAdjustment && stateOf(t.date) !== 'imported',
  );
  const candidateOf = (t: LedgerTransaction, effect: number): TxnCandidate => ({
    t,
    effect,
    date: t.date,
    ref: statementRef(t.refNo),
    merchant: t.merchant ?? t.note,
  });
  const mine = counted
    .map((t) => candidateOf(t, transactionEffect(t, account.id)))
    .filter((c) => c.effect !== 0);
  let pool = mine.filter((c) => !linked.has(c.t.id));

  /** One tier: pairs the open rows with the candidates, settles them, returns those left. */
  function tier<C extends Candidate>(
    candidates: readonly C[],
    fits: (row: StatementRow, c: C) => boolean,
    settled: (i: number, c: C) => void,
    options: { lockedToo?: boolean; extraCost?: (row: StatementRow, c: C) => number } = {},
  ): C[] {
    const pairs: Pair[] = [];
    for (const i of open) {
      if (locked(i) && options.lockedToo === false) continue;
      const row = rows[i]!;
      candidates.forEach((c, other) => {
        if (!fits(row, c)) return;
        const cost = costOf(row, c.date, c.merchant) + (options.extraCost?.(row, c) ?? 0);
        pairs.push({ row: i, other, cost });
      });
    }
    const used = new Set<number>();
    for (const [i, other] of assign(pairs)) {
      used.add(other);
      settled(i, candidates[other]!);
    }
    return candidates.filter((_, other) => !used.has(other));
  }

  const matched = (by: 'reference' | 'amount') => (i: number, c: TxnCandidate) =>
    settle(i, { state: 'matched', row: rows[i]!, transactionId: c.t.id, by }, c.t.id);
  pool = tier(pool, sameReference, matched('reference'));
  pool = tier(pool, sameEffect(0, NEAR_DAYS), matched('amount'));

  // ---------- Only the other own account's half ----------
  // Before the Inbox: confirming an item here would record the payment a second time.
  const sides = new Map<StatementRow, string | null>();
  const sideOf = (row: StatementRow) => {
    let id = sides.get(row);
    if (id === undefined) {
      id = otherSide(row, account, accounts).account?.id ?? null;
      sides.set(row, id);
    }
    return id;
  };
  const halves = counted
    .filter(
      (t) =>
        t.accountId !== account.id &&
        currencyOf.has(t.accountId) &&
        (t.type === 'expense' || t.type === 'income' || t.type === 'refund'),
    )
    .map((t) => candidateOf(t, transactionEffect(t, t.accountId)));
  const sameCurrency = (c: TxnCandidate) => currencyOf.get(c.t.accountId) === account.currency;
  tier(
    halves,
    (row, c) => {
      if (Math.sign(c.effect) === Math.sign(row.amount)) return false;
      if (sameCurrency(c) && c.effect !== -row.amount) return false;
      const days = daysOutside(row, c.date);
      if (c.ref !== null && row.refs.includes(c.ref) && days <= REFERENCE_DAYS) return true;
      return sameCurrency(c) && days <= NEAR_DAYS && sideOf(row) === c.t.accountId;
    },
    (i, c) => {
      const row = rows[i]!;
      const other = c.t.accountId;
      const here = Math.abs(row.amount);
      const there = Math.abs(c.effect);
      const received = (amount: number) => (sameCurrency(c) ? null : amount);
      settle(i, {
        state: 'other_side',
        row,
        transactionId: c.t.id,
        otherAccountId: other,
        patch: {
          type: 'transfer',
          categoryId: null,
          ...(row.amount < 0
            ? {
                accountId: account.id,
                counterAccountId: other,
                amount: here,
                counterAmount: received(there),
              }
            : {
                accountId: other,
                counterAccountId: account.id,
                amount: there,
                counterAmount: received(here),
              }),
        },
      });
    },
    { lockedToo: false },
  );

  // ---------- Waiting in the Inbox ----------
  let items: ItemCandidate[] = input.inboxItems.flatMap((item) => {
    // Already recorded through another message: its transaction is in the ledger.
    if (item.recordedAs !== null) return [];
    const effect = itemEffect(item, account);
    if (effect === undefined) return [];
    const { date, refNo, merchant } = item.draft;
    return [{ item, effect, date, ref: statementRef(refNo), merchant }];
  });
  const inInbox = (i: number, { item }: ItemCandidate) => {
    const row = rows[i]!;
    const draft = drafts.fromInbox(row, item);
    const { occurredAt, utcOffset, latitude, longitude } = item.draft;
    settle(i, {
      state: 'inbox',
      row,
      itemKey: item.key,
      messageIds: item.messageIds,
      draft,
      missing: missingFromDraft(draft, account, accounts),
      place: { occurredAt, utcOffset, latitude, longitude },
    });
  };
  items = tier(items, sameReference, inInbox);
  items = tier(items, sameEffect(0, NEAR_DAYS), inInbox);

  // ---------- Amounts the bank charged differently ----------
  const foreign = (t: LedgerTransaction) =>
    t.amountIsEstimate ||
    t.originalCurrency !== null ||
    (t.type === 'transfer' &&
      currencyOf.get(t.accountId) !== currencyOf.get(t.counterAccountId ?? ''));
  const percentOff = (row: StatementRow, c: TxnCandidate) =>
    (Math.abs(row.amount - c.effect) * 100) / Math.abs(row.amount);
  pool = tier(
    pool,
    (row, c) =>
      foreign(c.t) &&
      percentOff(row, c) <= ESTIMATE_PERCENT &&
      daysOutside(row, c.date) <= NEAR_DAYS,
    (i, c) => {
      const row = rows[i]!;
      const amount = Math.abs(row.amount);
      const patch =
        c.t.type !== 'transfer'
          ? { amount, amountIsEstimate: false }
          : c.t.accountId === account.id
            ? { amount }
            : { counterAmount: amount };
      settle(
        i,
        { state: 'estimate', row, transactionId: c.t.id, appAmount: c.effect, patch },
        c.t.id,
      );
    },
    { extraCost: percentOff },
  );
  // A message in another currency has no amount to compare: the charge the bank prints, else the
  // same shop.
  items = tier(
    items,
    (row, c) => {
      if (c.effect !== null || daysOutside(row, c.date) > NEAR_DAYS || conflicts(row, c))
        return false;
      const d = c.item.draft;
      const out =
        d.accountId === account.id && ['expense', 'transfer', 'investment'].includes(d.type);
      if (out !== row.amount < 0) return false;
      if (!row.original) return resembles(row, c.merchant);
      return (
        row.original.amount === (d.originalAmount ?? d.amount) &&
        row.original.currency === (d.originalCurrency ?? d.currency)
      );
    },
    inInbox,
  );

  // ---------- The same effect some days apart, or with conflicting references ----------
  const possible = (i: number, c: TxnCandidate) => {
    const row = rows[i]!;
    const draft = drafts.fromRow(row);
    const missing = missingFromDraft(draft, account, accounts);
    settle(i, { state: 'possible', row, transactionId: c.t.id, draft, missing });
  };
  pool = tier(pool, sameEffect(NEAR_DAYS + 1, FAR_DAYS), possible, { lockedToo: false });
  // Added as new, the row would leave its message waiting to record the payment again.
  // An item whose reference conflicts is another payment: it keeps waiting.
  tier(items, sameEffect(NEAR_DAYS + 1, FAR_DAYS), inInbox, { lockedToo: false });
  pool = tier(pool, conflictingEffect, possible, { lockedToo: false });

  // ---------- The rest ----------
  // A linked transaction that no row here stands for was booked outside the period. Booked
  // before it, the opening balance has it; booked after it, the closing balance doesn't yet.
  const settled = new Set(
    [...result.values()].map((r) => ('transactionId' in r ? r.transactionId : null)),
  );
  const elsewhere = mine.filter(
    (c) => linked.has(c.t.id) && !settled.has(c.t.id) && !bookedBefore.has(c.t.id),
  );
  return {
    rows: rows.map((row, i): ReconciledRow => {
      const made = result.get(i);
      if (made) return made;
      const reason = closed[i];
      if (reason)
        return { state: 'closed', row, reason, month: monthOf(row.date), transactionId: null };
      const draft = drafts.fromRow(row);
      return { state: 'new', row, draft, missing: missingFromDraft(draft, account, accounts) };
    }),
    appOnly: [...pool, ...elsewhere]
      .filter(
        (c) => c.date >= statement.from && c.date <= statement.to && stateOf(c.date) === 'open',
      )
      .map((c) => ({
        transactionId: c.t.id,
        date: c.date,
        effect: c.effect,
        mayPostLater: daysBetween(c.date, statement.to) <= LATE_DAYS,
      }))
      .sort((a, b) => b.date.localeCompare(a.date)),
  };
};
