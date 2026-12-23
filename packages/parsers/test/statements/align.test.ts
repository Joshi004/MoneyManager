/**
 * Explaining the balance (SPEC §6.8), and the promises of the whole import on random ledgers:
 * the lines add up, nothing is added twice, nothing missing is hidden, and importing again adds
 * nothing. A failure names its seed; `simulate(seed)` gives the same case again.
 */
import {
  accountBalance,
  monthOf,
  newId,
  transactionEffect,
  type AccountBalanceAt,
  type StatementLine,
} from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  align,
  comparePointOf,
  matchesToSend,
  missingFromDraft,
  reconcile,
  statementTransaction,
  type LedgerTransaction,
  type ParsedStatement,
  type ReconcileInput,
  type StatementAccount,
  type StatementRow,
} from '../../src/statements/index';
import { HDFC, SBI, categoryId, input, item, line, random, row, statement, txn } from './matching';

/** What GET /api/accounts/:id/balance answers, with November's actual balance when given. */
function balanceAt(
  account: StatementAccount & { openingBalance: number },
  ledger: readonly LedgerTransaction[],
  date: string,
  november: number | null = null,
): AccountBalanceAt {
  const at = (day: string) => accountBalance(account, ledger, day);
  const startOffset = november === null ? 0 : at('2026-11-30') - november;
  return {
    date,
    ledger: at(date),
    expected: at(date) - startOffset,
    startOffset,
    anchor: november === null ? null : { month: '2026-11', balance: november },
    neverChecked: false,
    month: 'open',
    openingBlockedBy: null,
    laterCount: 0,
    adjustments: [],
  };
}

const explain = (
  given: ReconcileInput,
  over: { opening?: number; november?: number; selected?: string[] } = {},
) => {
  const account = { ...given.account, openingBalance: over.opening ?? 0 };
  const { date } = comparePointOf(given.statement);
  return align({
    statement: given.statement,
    account,
    reconciliation: reconcile(given),
    balance: balanceAt(account, given.ledger, date, over.november),
    ledger: given.ledger,
    selected: new Set(over.selected),
  });
};

describe('the compared day', () => {
  const s = { to: '2026-12-23', closing: 100 };
  it('is the statement’s last, or a later one whose balance the bank prints', () => {
    expect(comparePointOf({ ...s, asOf: null })).toEqual({
      date: '2026-12-23',
      balance: 100,
      source: 'closing',
    });
    expect(comparePointOf({ ...s, asOf: { date: '2026-12-25', balance: 90 } })).toEqual({
      date: '2026-12-25',
      balance: 90,
      source: 'as_of',
    });
    expect(comparePointOf({ ...s, asOf: { date: '2026-12-23', balance: 90 } }).source).toBe(
      'closing',
    );
  });
});

describe('the lines', () => {
  it('nothing to explain', () => {
    const s = statement([row('2026-12-15', -500)], { opening: 1000 });
    const got = explain(input(s, { ledger: [txn('2026-12-15', 500)] }), { opening: 1000 });
    expect(got).toMatchObject({ app: 500, difference: 0, lines: [], unexplained: 0, resetTo: 500 });
  });

  it('names rows to add, estimates, app-only and later transactions', () => {
    const s = statement(
      [row('2026-12-10', -500), row('2026-12-11', -10000), row('2026-12-23', -300)],
      { opening: 50000 },
    );
    const ledger = [
      txn('2026-12-11', 9800, { amountIsEstimate: true }),
      txn('2026-12-24', 300),
      txn('2026-12-22', 70),
      txn('2026-12-05', 20),
    ];
    const got = explain(input(s, { ledger }), { opening: 50000, selected: [s.rows[0]!.key] });
    expect(got.lines).toEqual([
      { kind: 'rows_to_add', amount: -500, count: 1 },
      { kind: 'amounts_to_correct', amount: -200, count: 1 },
      { kind: 'app_only', amount: 90, count: 2 },
      { kind: 'dated_later', amount: -300, count: 1 },
    ]);
    expect(got).toMatchObject({
      app: 40110,
      difference: -910,
      unexplained: 0,
      afterAdding: 39610,
      // The bank's 39,200, before the two payments not on the statement and with the later one.
      resetTo: 39200 - 90 + 300,
      mayPostCount: 1,
    });
  });

  it('a possible row and its transaction cancel out until the owner decides', () => {
    const s = statement([row('2026-12-15', -500)]);
    const got = explain(input(s, { ledger: [txn('2026-12-10', 500)] }));
    expect(got.lines).toEqual([
      { kind: 'rows_to_add', amount: -500, count: 1 },
      { kind: 'app_only', amount: 500, count: 1 },
    ]);
    expect([got.difference, got.unexplained]).toEqual([0, 0]);
  });

  it('a starting balance that is off, and what is left', () => {
    const s = statement([row('2026-12-15', -500)], { opening: 5000 });
    const got = explain(input(s, { ledger: [txn('2026-12-15', 500)] }), {
      opening: 1000,
      november: 4800,
    });
    expect(got.lines).toEqual([{ kind: 'starting_balance', amount: 3800, count: 0 }]);
    expect([got.difference, got.unexplained]).toEqual([4000, 200]);
  });

  it('a row to add before the anchor’s month end is not explained twice', () => {
    const s = statement([row('2026-11-20', -500)], { from: '2026-11-15', opening: 1000 });
    const got = explain(input(s, { months: [] }), { opening: 1000, november: 500 });
    expect(got.lines).toEqual([{ kind: 'rows_to_add', amount: -500, count: 1 }]);
    expect(got.unexplained).toBe(0);
  });
});

// ---------- Random ledgers ----------

const AMOUNTS = [100, 100, 250, 500, 9900, 10000];
const pad = (n: number) => String(n).padStart(2, '0');

/** A random December: what the bank has, and what the earlier layers recorded of it. */
function simulate(seed: number) {
  const r = random(seed);
  const shift = (day: number, by: number) => `2026-12-${pad(Math.min(28, Math.max(1, day + by)))}`;
  const rows: StatementRow[] = [];
  const ledger: LedgerTransaction[] = [];
  const inboxItems = [];
  for (let n = r.int(0, 25); n > 0; n -= 1) {
    const day = r.int(1, 23);
    const amount = r.pick(AMOUNTS) * (r.chance(0.7) ? -1 : 1);
    const refs = r.chance(0.5) ? [`REF${10000000 + r.int(0, 30)}`] : [];
    const counter = r.chance(0.2) ? { digits: '3333', bank: 'sbi' } : null;
    const merchant = r.pick([null, 'BLUE CUP', 'GREEN LEAF']);
    rows.push(row(shift(day, 0), amount, { refs, counter, merchant }));

    const type = amount < 0 ? ('expense' as const) : ('income' as const);
    const size = Math.abs(amount);
    const refNo = refs[0] ? `00${refs[0].toLowerCase()}` : null;
    const date = shift(day, r.int(-2, 2));
    const kind = r.int(0, 7);
    if (kind <= 2) ledger.push(txn(date, size, { type, refNo, merchant }));
    else if (kind === 3)
      ledger.push(txn(date, size + r.int(0, 5), { type, amountIsEstimate: true }));
    else if (kind === 4) ledger.push(txn(shift(day, r.int(-9, 9)), size, { type }));
    else if (kind === 5) inboxItems.push(item(date, size, { type, merchant }));
    else if (kind === 6 && counter)
      ledger.push(
        txn(date, size, { type: type === 'income' ? 'expense' : 'income', accountId: 'sbi' }),
      );
  }
  for (let n = r.int(0, 4); n > 0; n -= 1)
    ledger.push(txn(shift(r.int(1, 23), 0), r.pick(AMOUNTS)));
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const s = statement(rows, { opening: r.int(-5000, 5000) });
  return { r, given: input(s, { ledger, inboxItems }) };
}

/** The transaction of a row as the server stores it. */
function record(
  r: StatementRow,
  draft: Parameters<typeof missingFromDraft>[0],
  account: StatementAccount,
  accounts: readonly StatementAccount[],
): LedgerTransaction {
  const complete = {
    ...draft,
    type: missingFromDraft(draft, account, accounts).includes('holding')
      ? r.amount < 0
        ? ('expense' as const)
        : ('income' as const)
      : draft.type,
    categoryId: draft.type === 'transfer' ? null : (draft.categoryId ?? categoryId('Groceries')),
  };
  const t = statementTransaction(r, complete, account, accounts, newId());
  return txn(t.date, t.amount, {
    id: t.id,
    type: t.type,
    accountId: t.accountId,
    counterAccountId: t.counterAccountId ?? null,
    counterAmount: t.counterAmount ?? null,
    refNo: t.refNo ?? null,
    merchant: t.merchant ?? null,
    note: t.note ?? null,
  });
}

/** Do everything the review offers, under the server's rules for stored lines. */
function applyAll(given: ReconcileInput, possible: 'same' | 'new') {
  const { account, accounts } = given;
  const { rows } = reconcile(given);
  let ledger = [...given.ledger];
  const lines: StatementLine[] = [...given.lines];
  const effectOf = (id: string) => {
    const t = ledger.find((x) => x.id === id)!;
    return transactionEffect(t, account.id);
  };
  const store = (r: StatementRow, id: string) => {
    if (effectOf(id) !== r.amount) throw new Error('not the bank’s amount');
    if (lines.some((l) => l.live && l.transactionId === id)) throw new Error('already linked');
    lines.push(line(r.key, id));
  };
  const add = (r: StatementRow, draft: Parameters<typeof missingFromDraft>[0]) => {
    const t = record(r, draft, account, accounts);
    ledger.push(t);
    store(r, t.id);
  };
  const patch = (id: string, change: object) => {
    ledger = ledger.map((t) => (t.id === id ? { ...t, ...change } : t));
  };
  const confirmed = new Set<string>();
  for (const x of rows) {
    if (x.state === 'new') add(x.row, x.draft);
    else if (x.state === 'inbox') {
      confirmed.add(x.itemKey);
      add(x.row, x.draft);
    } else if (x.state === 'possible') {
      if (possible === 'new') add(x.row, x.draft);
      else store(x.row, x.transactionId);
    } else if (x.state === 'estimate' || x.state === 'other_side') {
      patch(x.transactionId, x.patch);
      store(x.row, x.transactionId);
    }
  }
  for (const x of matchesToSend(rows)) store(x.row, x.transactionId);
  const inboxItems = given.inboxItems.filter((i) => !confirmed.has(i.key));
  return { ...given, ledger, lines, inboxItems };
}

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

describe('on random ledgers', () => {
  it('the lines and what is unexplained add up to the difference', () => {
    for (const seed of SEEDS) {
      const { r, given } = simulate(seed);
      // A wrong starting balance and a wrong November figure; the closing is off now and then.
      const leak = r.chance(0.3) ? r.int(-900, 900) : 0;
      const { statement: s } = given;
      const off = { ...given, statement: { ...s, closing: s.closing + leak } };
      const opening = s.opening + (r.chance(0.5) ? r.int(-900, 900) : 0);
      const got = explain(off, { opening, november: s.opening });
      const sum = got.lines.reduce((total, l) => total + l.amount, 0);
      expect(sum + got.unexplained, `seed ${seed}`).toBe(got.difference);
      // Every flow is in December here, so the lines find all but the leak.
      expect(got.unexplained, `seed ${seed}`).toBe(leak);
      expect(got.lines.every((l) => l.amount !== 0)).toBe(true);
    }
  });

  it('pairs one to one, and only equal effects count as matched', () => {
    for (const seed of SEEDS) {
      const { given } = simulate(seed);
      const got = reconcile(given);
      expect(got.rows.map((x) => x.row)).toEqual(given.statement.rows);
      const ids = [
        ...got.rows.flatMap((x) => ('transactionId' in x ? [x.transactionId] : [])),
        ...got.appOnly.map((x) => x.transactionId),
      ];
      const items = got.rows.flatMap((x) => (x.state === 'inbox' ? [x.itemKey] : []));
      expect(new Set(ids).size, `seed ${seed}`).toBe(ids.length);
      expect(new Set(items).size, `seed ${seed}`).toBe(items.length);
      for (const x of matchesToSend(got.rows)) {
        const t = given.ledger.find((l) => l.id === x.transactionId)!;
        expect(transactionEffect(t, 'hdfc'), `seed ${seed}`).toBe(x.row.amount);
      }
    }
  });

  it('importing again adds, sends and asks nothing', () => {
    for (const seed of SEEDS) {
      const { given } = simulate(seed);
      for (const possible of ['same', 'new'] as const) {
        const after = applyAll(given, possible);
        const again = reconcile(after).rows;
        const kinds = again.map((x) => (x.state === 'matched' ? x.by : x.state));
        expect(new Set(kinds), `seed ${seed}`).toEqual(new Set(again.length ? ['line'] : []));
        expect(explain(after, { opening: after.statement.opening }).unexplained).toBe(0);
      }
    }
  });

  it('a statement against the ledger it produced gives no new rows, even without its lines', () => {
    for (const seed of SEEDS) {
      const { given } = simulate(seed);
      const after = applyAll({ ...given, ledger: [], inboxItems: [] }, 'same');
      const got = reconcile({ ...after, lines: [] });
      expect(new Set(got.rows.map((x) => x.state)), `seed ${seed}`).toEqual(
        new Set(got.rows.length ? ['matched'] : []),
      );
      expect(got.appOnly, `seed ${seed}`).toEqual([]);
    }
  });

  it('overlapping statements add each row once', () => {
    for (const seed of SEEDS) {
      const { r, given } = simulate(seed);
      const all = given.statement.rows;
      const cut = (from: string, to: string): ParsedStatement =>
        statement(
          all.filter((x) => x.date >= from && x.date <= to),
          { from, to },
        );
      const start = { ...given, ledger: [], inboxItems: [] };
      const first = applyAll(
        { ...start, statement: cut('2026-12-01', `2026-12-${pad(r.int(12, 20))}`) },
        'new',
      );
      const second = applyAll(
        { ...first, statement: cut(`2026-12-${pad(r.int(5, 12))}`, '2026-12-23') },
        'new',
      );
      expect(second.ledger.length, `seed ${seed}`).toBe(all.length);
    }
  });

  it('transfers between two own accounts are recorded once, whichever statement is first', () => {
    for (const seed of SEEDS) {
      const r = random(seed);
      const mine: StatementRow[] = [];
      const theirs: StatementRow[] = [];
      for (let n = r.int(1, 10); n > 0; n -= 1) {
        const day = r.int(3, 20);
        const amount = r.pick(AMOUNTS) * (r.chance(0.5) ? -1 : 1);
        const refs = r.chance(0.5) ? [`REF${10000000 + n}`] : [];
        const on = (d: number, value: number, digits: string) =>
          row(`2026-12-${pad(d)}`, value, { refs, counter: { digits } });
        mine.push(on(day, amount, '3333'));
        theirs.push(on(day + r.int(0, 2), -amount, '1111'));
      }
      const sides = [
        { account: HDFC, statement: statement(mine) },
        { account: SBI, statement: statement(theirs, { institution: 'sbi', digits: '3333' }) },
      ];
      if (r.chance(0.5)) sides.reverse();
      let ledger: LedgerTransaction[] = [];
      for (const side of sides)
        ledger = [...applyAll({ ...input(side.statement), ...side, ledger }, 'same').ledger];
      expect(ledger.length, `seed ${seed}`).toBe(mine.length);
      expect(ledger.every((t) => t.type === 'transfer' && monthOf(t.date) === '2026-12')).toBe(
        true,
      );
    }
  });
});
