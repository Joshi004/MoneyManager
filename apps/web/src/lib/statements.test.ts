/** The statement review without its screen (SPEC §6.8, Phase 11f), on invented data. */
import {
  transactionEffect,
  type InboxConfirm,
  type StatementImportPost,
  type Transaction,
  type TransactionUpdate,
} from '@mm/core';
import type { InboxItem } from '@mm/parsers';
import {
  StatementError,
  align,
  reconcile,
  statementTransaction,
  type ParsedStatement,
  type StatementDraft,
  type StatementRow,
} from '@mm/parsers/statements';
import { describe, expect, it } from 'vitest';
import { ApiError } from '@/data/api';
import type { StatementReviewData } from '@/data';
import {
  ACCOUNTS,
  CARD,
  HDFC,
  MONTHS,
  NEO,
  categoryId,
  input,
  item,
  line,
  row,
  statement,
  txn,
} from '../../../../packages/parsers/test/statements/matching';
import {
  NO_CHOICES,
  actionsOf,
  addLabel,
  addTicked,
  buildReview,
  closedText,
  countsText,
  doneText,
  editType,
  forAlign,
  hasOpenChoices,
  newSession,
  nothingToAdd,
  periodText,
  refusalOf,
  rowFromStatement,
  tickedTotals,
  undoAdd,
  viewReview,
  withEdits,
  withoutCategory,
  type AddRequests,
  type Choices,
  type Review,
  type UndoRequests,
} from './statements';

const FOOD = categoryId('Groceries');

/** The app and its server, as far as the review can tell. */
function app(
  s: ParsedStatement,
  over: { ledger?: ReturnType<typeof txn>[]; items?: InboxItem[]; months?: typeof MONTHS } = {},
) {
  let clock = 0;
  const stamp = () => `2026-12-23T00:00:${String((clock += 1)).padStart(2, '0')}.000Z`;
  const ledger = new Map(
    (over.ledger ?? []).map((t) => [t.id, { ...t, updatedAt: stamp() } as unknown as Transaction]),
  );
  let items = [...(over.items ?? [])];
  let lines: ReturnType<typeof line>[] = [];
  const imports = new Map<string, string[]>();
  const confirmed = new Map<string, InboxItem>();
  const log: string[] = [];
  /** What goes wrong next: `before` writes nothing, `after` loses the answer only. */
  const faults: { call: string; when: 'before' | 'after'; error: Error }[] = [];

  async function call<T>(name: string, run: () => T): Promise<T> {
    log.push(name);
    const at = faults.findIndex((f) => f.call === name);
    const fault = at < 0 ? null : faults.splice(at, 1)[0]!;
    if (fault?.when === 'before') throw fault.error;
    const result = run();
    if (fault) throw fault.error;
    return Promise.resolve(result);
  }

  const review = (): Review => {
    const given = input(s, {
      ledger: [...ledger.values()],
      inboxItems: items,
      lines,
      months: over.months ?? MONTHS,
    });
    return {
      statement: s,
      account: HDFC as Review['account'],
      accounts: ACCOUNTS as Review['accounts'],
      categories: [],
      ledger: new Map(ledger),
      items: new Map(items.map((i) => [i.key, i])),
      dateProblem: () => null,
      reconciliation: reconcile(given),
    };
  };

  const api: AddRequests & UndoRequests = {
    refresh: () => call('refresh', review),
    confirm: ({ items: list }: { items: InboxConfirm[] }) =>
      call('confirm', () => {
        for (const c of list) {
          const found = items.find((i) => i.messageIds[0] === c.messageIds[0]);
          if (!found) throw new ApiError(409, 'CONFLICT', 'Already handled');
          items = items.filter((i) => i !== found);
          confirmed.set(c.transaction.id!, found);
          store(c.transaction as unknown as Transaction);
        }
      }),
    correct: (id: string, patch: TransactionUpdate) =>
      call('correct', () => {
        const next = { ...ledger.get(id)!, ...patch, updatedAt: stamp() } as Transaction;
        ledger.set(id, next);
        return next;
      }),
    send: (post: StatementImportPost) =>
      call('send', () => {
        const ids = imports.get(post.import.id) ?? [];
        for (const r of post.rows) {
          if (r.action === 'add') {
            if (ledger.has(r.transaction.id)) continue;
            store(r.transaction as unknown as Transaction);
            ids.push(r.transaction.id);
          } else if (!ledger.has(r.transactionId)) {
            throw new ApiError(400, 'VALIDATION_ERROR', 'No such transaction');
          }
          const id = r.action === 'add' ? r.transaction.id : r.transactionId;
          if (lines.some((l) => l.fingerprint === r.fingerprint)) throw new Error('Sent twice');
          lines.push(line(r.fingerprint, id));
        }
        imports.set(post.import.id, ids);
      }),
    undoImport: (id: string) =>
      call('undoImport', () => {
        if (!imports.has(id)) throw new ApiError(404, 'NOT_FOUND', 'No such import');
        for (const t of imports.get(id)!) ledger.delete(t);
        imports.delete(id);
        lines = [];
      }),
    unconfirm: (ids: string[]) =>
      call('unconfirm', () => {
        for (const id of ids) {
          ledger.delete(id);
          items.push(confirmed.get(id)!);
        }
      }),
    transaction: (id: string) => call('transaction', () => ledger.get(id)!),
  };
  function store(t: Transaction) {
    if (ledger.has(t.id)) throw new Error('Recorded twice');
    ledger.set(t.id, { ...t, status: 'confirmed', deletedAt: null, updatedAt: stamp() });
  }

  return {
    api,
    review,
    log,
    ledger,
    waiting: () => items.length,
    fail: (call: string, when: 'before' | 'after', error: Error = new TypeError('No connection')) =>
      faults.push({ call, when, error }),
    /** The account's balance, from 0. */
    balance: () =>
      [...ledger.values()].reduce((sum, t) => sum + transactionEffect(t as never, HDFC.id), 0),
  };
}

const press = (
  a: ReturnType<typeof app>,
  choices: Choices = NO_CHOICES,
  session = newSession(),
  shown = actionsOf(a.review(), viewReview(a.review(), choices)),
) =>
  addTicked({
    shown,
    planAgain: (r) => actionsOf(r, viewReview(r, choices)),
    session,
    fileHash: 'f'.repeat(64),
    api: a.api,
    onProgress: () => {},
  });

const pay = (n: number) =>
  row('2026-12-10', -(1000 + n), { merchant: `SHOP ${n}`, refs: [`90000000${n}`] });
const pays = (n: number) => statement(Array.from({ length: n }, (_, i) => pay(i)));
const withCategory = (s: ParsedStatement): Choices => ({
  ...NO_CHOICES,
  edits: Object.fromEntries(s.rows.map((r) => [r.key, { categoryId: FOOD }])),
});

describe('the review as shown', () => {
  const s = statement([
    row('2026-12-02', -500, { merchant: 'KNOWN SHOP' }),
    row('2026-12-03', -700, { merchant: 'QZX TRADERS' }),
    row('2026-12-20', -900, { merchant: 'QZX TRADERS' }),
    row('2026-12-05', -5000, { counter: { digits: '3333' } }),
  ]);
  const [, first, last, transfer] = s.rows as [
    StatementRow,
    StatementRow,
    StatementRow,
    StatementRow,
  ];
  const a = app(s, { ledger: [txn('2026-12-02', 500)] });

  it('ticks the complete rows, newest first, and leaves the rest', () => {
    const view = viewReview(a.review(), NO_CHOICES);
    expect(view.matched).toHaveLength(1);
    expect(view.toAdd.map((v) => v.key)).toEqual([last.key, transfer.key, first.key]);
    expect(view.ticked.map((v) => v.key)).toEqual([transfer.key]);
    expect(withoutCategory(view.toAdd)).toEqual({ expense: [last.key, first.key], income: [] });
    expect(countsText(view)).toBe('4 rows · 1 already in the app · 3 to add');
    expect(tickedTotals(view)).toEqual({ out: 5000, received: 0 });
  });

  it('ticks a row once it is complete, unless it was unticked', () => {
    const edits = { [first.key]: { categoryId: FOOD }, [last.key]: { categoryId: FOOD } };
    const all = viewReview(a.review(), { ...NO_CHOICES, edits });
    expect(all.ticked).toHaveLength(3);
    expect(addLabel(all.ticked)).toBe('Add 3');
    const choices = { ...NO_CHOICES, edits, unticked: { [transfer.key]: true } };
    const view = viewReview(a.review(), choices);
    expect(view.ticked).toHaveLength(2);
    expect([hasOpenChoices(NO_CHOICES, view), hasOpenChoices(choices, view)]).toEqual([
      false,
      true,
    ]);
    // Once its rows are recorded, a choice can't be lost any more.
    const keys = [first.key, last.key, transfer.key];
    const saved = viewReview(a.review(), choices, { saved: keys, ids: {} });
    expect(hasOpenChoices(choices, saved)).toBe(false);
  });

  it('shows a row recorded a moment ago as already in the app', () => {
    const view = viewReview(a.review(), NO_CHOICES, {
      saved: [transfer.key],
      ids: { [transfer.key]: 'new-id' },
    });
    expect(view.matched.map((r) => r.transactionId)).toContain('new-id');
    expect(view.toAdd).toHaveLength(2);
  });

  it('never decides a row to check for the owner', () => {
    const near = app(statement([row('2026-12-15', -500)]), { ledger: [txn('2026-12-10', 500)] });
    const review = near.review();
    const { key } = review.reconciliation.rows[0]!.row;
    const open = viewReview(review, NO_CHOICES);
    expect(open.toCheck.map((v) => [v.r.state, v.ticked])).toEqual([['possible', false]]);
    const same = viewReview(review, { ...NO_CHOICES, decisions: { [key]: 'same' } });
    expect(addLabel(same.ticked)).toBe('Save 1 change');
    expect(tickedTotals(same)).toEqual({ out: 0, received: 0 });
    // Add as new still needs its category.
    const asNew = { ...NO_CHOICES, decisions: { [key]: 'new' as const } };
    expect(viewReview(review, asNew).ticked).toHaveLength(0);
    const ready = { ...asNew, edits: { [key]: { categoryId: FOOD } } };
    expect(viewReview(review, ready).ticked).toHaveLength(1);
  });

  it('gives the balance the rows whose Add changes it', () => {
    const near = app(statement([row('2026-12-15', -500), pay(1)]), {
      ledger: [txn('2026-12-10', 500)],
    });
    const review = near.review();
    const [possible, fresh] = review.reconciliation.rows.map((r) => r.row.key) as [string, string];
    const view = viewReview(review, {
      ...NO_CHOICES,
      edits: { [fresh]: { categoryId: FOOD } },
      decisions: { [possible]: 'same' },
    });
    const given = forAlign(review, view);
    expect([...given.selected]).toEqual([fresh]);
    const result = align({
      statement: review.statement,
      account: HDFC,
      endLedger: null,
      balance: { ledger: -500, startOffset: 0 } as never,
      ledger: [...review.ledger.values()],
      ...given,
    });
    expect(result.afterAdding).toBe(review.statement.closing);
    expect(result.unexplained).toBe(0);
  });
});

describe('a row’s details', () => {
  const draft: StatementDraft = {
    type: 'expense',
    date: '2026-12-10',
    otherAccountId: null,
    otherAmount: null,
    categoryId: FOOD,
    merchant: 'Blue Cup',
    note: null,
    refNo: null,
    originalAmount: null,
    originalCurrency: null,
  };

  it('hold only what the type records', () => {
    expect(withEdits(draft, { type: 'transfer', otherAccountId: 'sbi' })).toMatchObject({
      categoryId: null,
      merchant: null,
      otherAccountId: 'sbi',
    });
    expect(withEdits(draft, { otherAccountId: 'sbi' }).otherAccountId).toBeNull();
    expect(withEdits(draft, { type: 'investment' }).categoryId).toBeNull();
  });

  it('keep the category while it fits the type, else return to the suggestion', () => {
    expect(editType(draft, draft, 'refund')).toEqual({ type: 'refund', categoryId: FOOD });
    expect(editType(draft, draft, 'income')).toEqual({ type: 'income', categoryId: null });
    const transfer = withEdits(draft, { type: 'transfer' });
    expect(editType(transfer, draft, 'expense').categoryId).toBe(FOOD);
  });

  it.each<[string, number, Partial<StatementDraft>]>([
    ['an expense', -4200, {}],
    ['a refund', 4200, { type: 'refund' }],
    ['a transfer out', -4200, { type: 'transfer', otherAccountId: 'sbi' }],
    ['a transfer in', 4200, { type: 'transfer', otherAccountId: 'sbi' }],
    ['a transfer out abroad', -4200, { type: 'transfer', otherAccountId: 'neo', otherAmount: 180 }],
    [
      'a transfer in from abroad',
      4200,
      { type: 'transfer', otherAccountId: 'neo', otherAmount: 180 },
    ],
  ])('%s is shown as it will be saved', (_, amount, edits) => {
    const d = withEdits(draft, edits);
    const r = row('2026-12-10', amount);
    const saved = statementTransaction(r, d, HDFC, ACCOUNTS, 'id');
    const shown = rowFromStatement(r, d, HDFC, ACCOUNTS);
    const fields = [
      'type',
      'date',
      'accountId',
      'counterAccountId',
      'amount',
      'counterAmount',
      'categoryId',
      'merchant',
    ] as const;
    for (const f of fields) expect(shown[f] ?? null, f).toEqual(saved[f] ?? null);
    const currency = [HDFC, NEO].find((x) => x.id === shown.accountId)?.currency ?? 'INR';
    expect(shown.currency).toBe(currency);
  });
});

describe('words', () => {
  it('period', () => {
    expect(periodText('2026-12-01', '2026-12-22')).toBe('1 – 22 Dec 2026');
    expect(periodText('2025-11-16', '2025-12-15')).toBe('16 Nov – 15 Dec 2025');
    expect(periodText('2025-12-16', '2026-01-15')).toBe('16 Dec 2025 – 15 Jan 2026');
    expect(periodText('2026-12-22', '2026-12-22')).toBe('22 Dec 2026');
  });

  it('nothing to add is a result, with its reason', () => {
    const s = statement([row('2026-12-02', -500), row('2026-12-04', -600)]);
    const both = app(s, { ledger: [txn('2026-12-02', 500), txn('2026-12-04', 600)] });
    const known = viewReview(both.review(), NO_CHOICES);
    expect(nothingToAdd(known, s)).toEqual({
      title: 'All 2 rows are already in the app',
      detail: null,
    });
    const old = statement([row('2026-11-02', -500)], { from: '2026-11-01', to: '2026-11-30' });
    const closed = viewReview(app(old).review(), NO_CHOICES);
    expect(nothingToAdd(closed, old)?.title).toBe('1 – 30 Nov 2026 is closed. Nothing to add.');
    expect(nothingToAdd(closed, old)?.detail).toContain('imported from the cash sheet');
    expect(closedText(closed.closed[0]!)).toBe('November 2026 was imported from the cash sheet');
    expect(countsText(closed)).toBe('1 row · 1 in closed months');
    expect(nothingToAdd(viewReview(app(s).review(), NO_CHOICES), s)).toBeNull();
    const empty = statement([]);
    expect(nothingToAdd(viewReview(app(empty).review(), NO_CHOICES), empty)?.title).toBe(
      'Nothing to add',
    );
  });

  it('every refusal says what to do', () => {
    expect(refusalOf(new StatementError('self_check', 'Row 4 is off.'))).toMatchObject({
      message: 'Row 4 is off.',
      next: expect.stringContaining('again'),
    });
    expect(refusalOf(new StatementError('numbers', 'Use the Excel file.')).next).toBeNull();
    expect(refusalOf(new TypeError('x')).next).toContain('connection');
  });
});

describe('Add', () => {
  const s = statement([
    pay(1),
    row('2026-12-12', -45_000, { merchant: 'CORNER CAFE' }),
    row('2026-12-14', -10_300),
    row('2026-12-16', -7_000),
  ]);
  const [fresh, waiting, estimate, possible] = s.rows.map((r) => r.key) as [
    string,
    string,
    string,
    string,
  ];
  const start = () =>
    app(s, {
      ledger: [
        txn('2026-12-14', 10_000, { id: 'guess', amountIsEstimate: true }),
        txn('2026-12-11', 7_000, { id: 'earlier' }),
      ],
      items: [item('2026-12-12', 45_000)],
    });
  const choices: Choices = {
    ...NO_CHOICES,
    edits: { [fresh]: { categoryId: FOOD }, [waiting]: { categoryId: FOOD } },
    decisions: { [estimate]: 'correct', [possible]: 'same' },
  };

  it('records each row once: the Inbox first, then the edits, then the import', async () => {
    const a = start();
    expect(viewReview(a.review(), choices).ticked).toHaveLength(4);
    const result = await press(a, choices);
    expect(result.status).toBe('done');
    expect(a.log).toEqual(['refresh', 'confirm', 'correct', 'send', 'send']);
    expect(doneText(result.session)).toBe('2 added and 2 changes saved');
    expect(a.balance()).toBe(s.closing);
    expect(a.waiting()).toBe(0);
    // The same file again.
    const again = viewReview(a.review(), NO_CHOICES);
    expect(nothingToAdd(again, s)?.title).toBe('All 4 rows are already in the app');
  });

  it('Undo puts everything back as it was', async () => {
    const a = start();
    const before = a.balance();
    const { session } = await press(a, choices);
    expect(await undoAdd(session, a.api, () => {})).toEqual({ kept: 0 });
    expect(a.balance()).toBe(before);
    expect(a.waiting()).toBe(1);
    expect(a.ledger.get('guess')).toMatchObject({ amount: 10_000, amountIsEstimate: true });
    expect(viewReview(a.review(), choices).ticked).toHaveLength(4);
  });

  it('Undo leaves a corrected transaction that was changed since', async () => {
    const a = start();
    const { session } = await press(a, choices);
    await a.api.correct('guess', { note: 'Checked' });
    expect(await undoAdd(session, a.api, () => {})).toEqual({ kept: 1 });
    expect(a.ledger.get('guess')).toMatchObject({ amount: 10_300, note: 'Checked' });
  });

  it('a failed Undo goes on where it stopped', async () => {
    const a = start();
    let { session } = await press(a, choices);
    const keep = (next: typeof session) => {
      session = next;
    };
    a.fail('unconfirm', 'before');
    await expect(undoAdd(session, a.api, keep)).rejects.toThrow('No connection');
    await undoAdd(session, a.api, keep);
    expect(a.log.filter((c) => c === 'undoImport')).toHaveLength(1);
    expect(a.waiting()).toBe(1);
  });

  it('keeps the first 25 when the second request fails, and goes on without doubling', async () => {
    for (const when of ['before', 'after'] as const) {
      const many = pays(60);
      const a = app(many);
      const send = a.api.send;
      let n = 0;
      a.api.send = (post) => {
        n += 1;
        if (n === 2) a.fail('send', when);
        return send(post);
      };
      const first = await press(a, withCategory(many));
      expect(first).toMatchObject({ status: 'failed', message: 'No connection', key: null });
      // Rows that were stored although their answer was lost are found at once.
      expect(first.session.saved).toHaveLength(when === 'before' ? 25 : 50);
      const second = await press(a, withCategory(many), first.session);
      expect(second.status).toBe('done');
      expect(a.ledger.size).toBe(60);
      expect(a.balance()).toBe(many.closing);
      // All of it is one import: one Undo.
      await undoAdd(second.session, a.api, () => {});
      expect(a.ledger.size).toBe(0);
    }
  });

  it('finds a confirm whose answer was lost, and still undoes it', async () => {
    const a = start();
    a.fail('confirm', 'after');
    const first = await press(a, choices);
    expect(first).toMatchObject({ status: 'failed' });
    expect(first.session.confirmed).toHaveLength(1);
    const second = await press(a, choices, first.session);
    expect(second.status).toBe('done');
    expect(second.session.confirmed).toHaveLength(1);
    expect(a.balance()).toBe(s.closing);
    await undoAdd(second.session, a.api, () => {});
    expect(a.waiting()).toBe(1);
  });

  it('is done when only the last answer was lost', async () => {
    const few = pays(3);
    const a = app(few);
    a.fail('send', 'after');
    const result = await press(a, withCategory(few));
    expect(result.status).toBe('done');
    expect(result.session.added).toHaveLength(3);
    // Offline, nobody can tell: the next Add finds them.
    const b = app(few);
    b.fail('send', 'after');
    const refresh = b.api.refresh;
    let n = 0;
    b.api.refresh = () => (++n === 2 ? Promise.reject(new Error('Offline')) : refresh());
    const lost = await press(b, withCategory(few));
    expect(lost).toMatchObject({ status: 'failed' });
    expect(lost.session.saved).toEqual([]);
    expect(await press(b, withCategory(few), lost.session)).toMatchObject({ status: 'done' });
    expect(b.ledger.size).toBe(3);
  });

  it('names the row the server refuses', async () => {
    const many = pays(3);
    const a = app(many);
    a.fail(
      'send',
      'before',
      new ApiError(400, 'VALIDATION_ERROR', 'Shop 1: no', 'rows.1.transaction'),
    );
    const result = await press(a, withCategory(many));
    const sent = viewReview(a.review(), withCategory(many)).ticked;
    expect(result).toMatchObject({ status: 'failed', key: sent[1]!.key });
    expect(a.ledger.size).toBe(0);
  });

  it('leaves out a row recorded meanwhile, and stops when one became something else', async () => {
    const many = pays(2);
    const chosen = withCategory(many);
    const a = app(many);
    const shown = actionsOf(a.review(), viewReview(a.review(), chosen));
    a.ledger.set('phone', txn('2026-12-10', 1000, { id: 'phone' }) as unknown as Transaction);
    expect(await press(a, chosen, newSession(), shown)).toMatchObject({ status: 'done' });
    expect(a.ledger.size).toBe(2);

    const b = app(many);
    // The same amount five days earlier: now it is a row to check.
    b.ledger.set('phone', txn('2026-12-05', 1000, { id: 'phone' }) as unknown as Transaction);
    expect(await press(b, chosen, newSession(), shown)).toMatchObject({ status: 'changed' });
    expect(b.log).toEqual(['refresh']);
  });

  it('goes on when an Inbox item was decided on another device', async () => {
    const a = start();
    const confirm = a.api.confirm;
    a.api.confirm = async (given) => {
      a.api.confirm = confirm;
      await confirm({
        items: given.items.map((i) => ({
          ...i,
          transaction: { ...i.transaction, id: 'other-device' },
        })),
      });
      throw new ApiError(409, 'CONFLICT', 'Already handled');
    };
    const result = await press(a, choices);
    expect(result.status).toBe('done');
    expect(result.session.confirmed).toEqual([]);
    expect(a.balance()).toBe(s.closing);
  });
});

describe('the app’s data', () => {
  const data = {
    accounts: ACCOUNTS,
    categories: [],
    months: MONTHS,
    inbox: { messages: [], payeeCategories: [] },
    ledger: [txn('2026-12-02', 500)],
    lines: [],
    tooMany: false,
  } as unknown as StatementReviewData;

  it('becomes a review of the account, with the days a row can be dated', () => {
    const s = statement([row('2026-12-02', -500)]);
    const review = buildReview(s, HDFC.id, data)!;
    expect(review.reconciliation.rows[0]!.state).toBe('matched');
    expect(review.dateProblem('2026-11-30')).toBe('November 2026 was imported');
    expect(review.dateProblem('2024-12-31')).toContain('Opened on');
    expect(review.dateProblem('2999-01-01')).toContain('today');
    expect(review.dateProblem('')).toBe('Choose a date');
    expect(review.dateProblem('2026-12-02')).toBeNull();
    expect(buildReview(s, 'gone', data)).toBeNull();
    expect(buildReview(s, CARD.id, data)?.account.id).toBe(CARD.id);
  });
});
