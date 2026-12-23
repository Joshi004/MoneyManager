import { describe, expect, it } from 'vitest';
import { balancesFor } from './balance';
import { VALUE_CHANGE_ID } from './categories';
import { convert, crossRate } from './fx';
import {
  ATTENTION_ATTEMPTS,
  IN_FLIGHT_MS,
  buildRow,
  changedInput,
  classifyAnswer,
  compareTransactions,
  discardOp,
  dropSent,
  endsRun,
  foldOp,
  inputFromRow,
  isGone,
  isHandledElsewhere,
  isUnreadable,
  matchesTransactionQuery,
  needsAttention,
  neverAttempted,
  newOp,
  nextDueAt,
  nextOp,
  overlayAccounts,
  overlayMessages,
  overlaySpending,
  overlayTransaction,
  overlayTransactions,
  readOps,
  retryDelay,
  retryOp,
  selectTransactions,
  settleOp,
  startAttempt,
  type OutboxKind,
  type OutboxOp,
  type RowContext,
} from './outbox';
import { FILTER_CASES, FILTER_CATEGORIES, FILTER_ROWS } from './outbox-cases';
import {
  TransactionCreateSchema,
  TransactionUpdateSchema,
  type SpendingResponse,
  type RawMessage,
  type Transaction,
  type TransactionCreate,
  type TransactionUpdate,
} from './schemas';
import { baseMonthSummary } from './summary';

const uuid = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const [BANK, CARD, DIRHAM, DOLLAR] = [uuid(1), uuid(2), uuid(3), uuid(4)];
const [FOOD, RENT] = [uuid(11), uuid(12)];
const [TRIP, EVENT] = [uuid(21), uuid(22)];
const T0 = '2026-12-10T08:00:00.000Z';
const NOW = '2026-12-20T08:00:00.000Z';
const MONTH = '2026-12';

const PER_USD = { INR: 900_000_000_000, AED: 36_725_000_000 };
const ACCOUNTS = [
  { id: BANK, currency: 'INR', openingBalance: 100_000_00, openingDate: '2026-12-01' },
  { id: CARD, currency: 'INR', openingBalance: 0, openingDate: '2026-12-05' },
  { id: DIRHAM, currency: 'AED', openingBalance: 1_000_00, openingDate: '2026-12-01' },
  { id: DOLLAR, currency: 'USD', openingBalance: 50_00, openingDate: '2026-12-01' },
];
const ctx: RowContext = {
  now: NOW,
  baseCurrency: 'INR',
  accounts: ACCOUNTS,
  labels: [
    { id: TRIP, name: 'trip' },
    { id: EVENT, name: 'Event' },
  ],
  folios: [{ id: uuid(31), instrumentId: uuid(32) }],
  rate: (from, to) => crossRate(from, to, PER_USD),
  perUsd: PER_USD,
};

const entry = (n: number, over: Partial<TransactionCreate> = {}): TransactionCreate => ({
  id: uuid(100 + n),
  type: 'expense',
  date: '2026-12-10',
  accountId: BANK,
  amount: 420_00,
  categoryId: FOOD,
  ...over,
});
const rowOf = (n: number, over: Partial<TransactionCreate> = {}, at = T0): Transaction =>
  buildRow(entry(n, over), null, { ...ctx, now: at });

let seq = 0;
const op = (kind: OutboxKind, fields: Partial<OutboxOp> & { entityId: string }): OutboxOp => ({
  ...newOp({ opId: `op-${++seq}`, kind, entityId: fields.entityId, createdAt: NOW }),
  ...fields,
});
const createOp = (input: TransactionCreate, over: Partial<OutboxOp> = {}): OutboxOp =>
  op('create', { entityId: input.id!, body: input, row: buildRow(input, null, ctx), ...over });
/** An edit as the form makes it: the changed fields against the row it shows. */
const updateOp = (
  before: Transaction,
  input: TransactionUpdate,
  over: Partial<OutboxOp> = {},
): OutboxOp =>
  op('update', {
    entityId: before.id,
    body: changedInput(input, before),
    row: buildRow(input, before, ctx),
    before,
    ...over,
  });
const deleteOp = (before: Transaction, over: Partial<OutboxOp> = {}): OutboxOp =>
  op('delete', { entityId: before.id, before, ...over });

const UNKNOWN = {
  attempts: 1,
  lastAttemptAt: 1000,
  error: { code: 'NETWORK', message: 'x' },
} satisfies Partial<OutboxOp>;
const REJECTED = {
  state: 'rejected',
  attempts: 1,
  lastAttemptAt: 1000,
  error: { code: 'CONFLICT', message: 'locked' },
} satisfies Partial<OutboxOp>;
const GONE = {
  ...REJECTED,
  error: { code: 'NOT_FOUND', message: 'Transaction not found' },
} satisfies Partial<OutboxOp>;

// ---------- The server, in core's own functions ----------

const serverAccounts = (rows: readonly Transaction[]) => {
  const balances = balancesFor(ACCOUNTS, rows);
  return ACCOUNTS.map((a) => {
    const balance = balances.get(a.id)!;
    return { ...a, balance, baseBalance: convert(balance, a.currency, 'INR', PER_USD) };
  });
};

/** GET /api/spending over rows, checked against `baseMonthSummary`, which it must agree with. */
function serverSpending(rows: readonly Transaction[], month = MONTH): SpendingResponse {
  const cats = new Map<string | null, number>();
  const days = new Map<string, number>();
  for (const t of rows) {
    if (t.status !== 'confirmed' || t.deletedAt !== null || !t.date.startsWith(month)) continue;
    if (t.type !== 'expense' && t.type !== 'refund') continue;
    if (t.categoryId === VALUE_CHANGE_ID) continue;
    const base = t.baseAmount ?? (t.currency === 'INR' ? t.amount : null);
    if (base === null) continue;
    const amount = t.type === 'expense' ? base : -base;
    cats.set(t.categoryId, (cats.get(t.categoryId) ?? 0) + amount);
    days.set(t.date, (days.get(t.date) ?? 0) + amount);
  }
  // Its callers leave Value change rows out in SQL.
  const counted = rows.filter((t) => t.categoryId !== VALUE_CHANGE_ID);
  const { totals, unconvertedCount } = baseMonthSummary(counted, [], month, 'INR');
  const daily = [...days].map(([date, amount]) => ({ date, amount }));
  expect(daily.reduce((sum, d) => sum + d.amount, 0)).toBe(totals.spending);
  return {
    month,
    baseCurrency: 'INR',
    total: totals.spending,
    byCategory: [...cats]
      .filter(([, amount]) => amount !== 0)
      .map(([categoryId, amount]) => ({ categoryId, amount })),
    daily: daily.filter((d) => d.amount !== 0).sort((a, b) => (a.date < b.date ? -1 : 1)),
    unconvertedCount,
  };
}
const sorted = (s: SpendingResponse) => ({
  ...s,
  byCategory: [...s.byCategory].sort((a, b) =>
    (a.categoryId ?? '') < (b.categoryId ?? '') ? -1 : 1,
  ),
});

/** Laid over the answers for `saved`, the operations must give the answers for `after`. */
function expectSame(saved: Transaction[], ops: OutboxOp[], after: Transaction[]) {
  const got = overlayAccounts(serverAccounts(saved), ops, 5000, 'INR');
  const want = serverAccounts(after);
  expect(got.map((a) => a.balance)).toEqual(want.map((a) => a.balance));
  // The server revalues a foreign balance as a whole at the current rate: a rounding step apart
  // at most, unless an entry has a rate of its own.
  const ownRate = ops
    .flatMap((o) => [o.row?.baseRate, o.before?.baseRate])
    .some((r) => r && r !== crossRate('AED', 'INR', PER_USD) && r !== 90 * 10 ** 10);
  got.forEach((a, i) => {
    if (ownRate && a.currency !== 'INR') return;
    const off = Math.abs(a.baseBalance! - want[i]!.baseBalance!);
    expect(off).toBeLessThanOrEqual(a.currency === 'INR' ? 0 : ops.length + 1);
  });
  for (const month of ['2026-11', MONTH, '2027-01']) {
    expect(sorted(overlaySpending(serverSpending(saved, month), ops, 5000))).toEqual(
      sorted(serverSpending(after, month)),
    );
  }
  const list = overlayTransactions([...saved].sort(compareTransactions), ops, 5000, {}, []);
  expect(list.map((t) => t.id)).toEqual([...after].sort(compareTransactions).map((t) => t.id));
}

describe('balances and spending: the same before and after an entry is saved', () => {
  const creates: [string, Partial<TransactionCreate>][] = [
    ['expense', {}],
    ['refund', { type: 'refund' }],
    ['income', { type: 'income' }],
    ['pending expense', { status: 'pending' }],
    ['card bill', { type: 'transfer', counterAccountId: CARD, categoryId: null }],
    ['before the card opened', { date: '2026-12-03', type: 'transfer', counterAccountId: CARD }],
    ['foreign expense', { accountId: DIRHAM, amount: 33_33 }],
    ['foreign expense, own rate', { accountId: DIRHAM, baseRate: 250_000_000_000 }],
    [
      'cross-currency transfer',
      { type: 'transfer', accountId: DIRHAM, counterAccountId: BANK, counterAmount: 10_291_33 },
    ],
    [
      'transfer between two foreign currencies',
      { type: 'transfer', accountId: DIRHAM, counterAccountId: DOLLAR, counterAmount: 114_00 },
    ],
    ['investment', { type: 'investment', folioId: uuid(31), quantity: 1000 }],
    ['redemption', { type: 'redemption', folioId: uuid(31), quantity: 1000 }],
    ['Value change', { categoryId: VALUE_CHANGE_ID }],
    ['no category', { categoryId: null }],
    ['next month', { date: '2027-01-01' }],
  ];
  const saved = [rowOf(90), rowOf(91, { type: 'refund', amount: 20_00, date: '2026-12-11' })];

  it.each(creates)('create: %s', (_, over) => {
    const o = createOp(entry(1, over));
    expectSame(saved, [o], [...saved, o.row!]);
  });

  it.each(creates)('delete: %s', (_, over) => {
    const row = rowOf(1, over);
    expectSame([...saved, row], [deleteOp(row)], saved);
  });

  it.each(creates)('edit to: %s', (_, over) => {
    const row = rowOf(1, { date: '2026-12-09', amount: 77_00, categoryId: RENT });
    const o = updateOp(row, { ...entry(1), ...over });
    expectSame([...saved, row], [o], [...saved, o.row!]);
  });

  it('an entry edited and deleted while its outcome is unknown', () => {
    const o = createOp(entry(1), UNKNOWN);
    const edit = updateOp(o.row!, { amount: 500_00, accountId: CARD }, UNKNOWN);
    expectSame(saved, [o, edit], [...saved, edit.row!]);
    expectSame(saved, [o, edit, deleteOp(edit.row!)], saved);
  });

  it('a row without a base amount moves the count, not the total', () => {
    const noRate = { ...ctx, rate: () => null };
    const input = entry(1, { accountId: DIRHAM });
    const row = buildRow(input, null, noRate);
    expect(row).toMatchObject({ baseAmount: null, baseRate: null });
    const o = op('create', { entityId: row.id, body: input, row });
    const spending = overlaySpending(serverSpending(saved), [o], 5000);
    expect(spending).toEqual({ ...serverSpending(saved), unconvertedCount: 1 });
    const dirham = overlayAccounts(serverAccounts(saved), [o], 5000, 'INR')[2]!;
    expect(dirham).toMatchObject({ balance: 580_00, baseBalance: null });
    // Entering its rate brings it back into the total.
    const rated = updateOp(row, { baseRate: 245_000_000_000 });
    expectSame([row], [rated], [rated.row!]);
  });

  it('counts a base-currency row stored without a base amount', () => {
    const legacy = { ...rowOf(1), baseAmount: null };
    expectSame([...saved, legacy], [deleteOp(legacy)], saved);
  });

  it('changes nothing when nothing applies: the same objects come back', () => {
    const accounts = serverAccounts(saved);
    const spending = serverSpending(saved);
    const ignore = op('ignore', { entityId: 'm1', messageIds: ['m1'] });
    for (const ops of [[], [ignore]]) {
      expect(overlayAccounts(accounts, ops, 0, 'INR')).toBe(accounts);
      expect(overlaySpending(spending, ops, 0)).toBe(spending);
      expect(overlayTransactions(saved, ops, 0, {}, [])).toBe(saved);
    }
    // A new note moves no money.
    const note = updateOp(saved[0]!, { note: 'x' });
    expect(overlayAccounts(accounts, [note], 0, 'INR')).toEqual(accounts);
    expect(overlaySpending(spending, [note], 0)).toEqual(spending);
  });
});

describe('when an operation counts', () => {
  const row = rowOf(1);

  it('sent: only on data fetched before the answer', () => {
    const o = createOp(entry(1), { state: 'sent', attempts: 1, ackedAt: 2000 });
    for (const [fetchedAt, there] of [
      [1999, true],
      [2000, true],
      [2001, false],
    ] as const) {
      expect(overlayTransactions([], [o], fetchedAt, {}, []).length).toBe(there ? 1 : 0);
      const bank = overlayAccounts(serverAccounts([]), [o], fetchedAt, 'INR')[0]!;
      expect(bank.balance).toBe(there ? 99_580_00 : 100_000_00);
      const total = overlaySpending(serverSpending([]), [o], fetchedAt).total;
      expect(total).toBe(there ? 420_00 : 0);
      expect(dropSent([o], fetchedAt, 0)).toEqual(there ? [o] : []);
    }
    expect(dropSent([createOp(entry(1))], 9999, 9999)).toHaveLength(1);
    // A confirm also waits for the Inbox, an ignore only for that.
    const sent = { state: 'sent' as const, ackedAt: 2000, messageIds: ['m1'] };
    const confirm = op('confirm', { entityId: uuid(1), ...sent });
    const ignore = op('ignore', { entityId: 'm1', ...sent });
    expect(dropSent([confirm, ignore], 2001, 2000)).toEqual([confirm, ignore]);
    expect(dropSent([confirm, ignore], 2000, 2001)).toEqual([confirm]);
    expect(dropSent([confirm, ignore], 2001, 2001)).toEqual([]);
  });

  it('a rejected entry and edit still count; a rejected delete does not', () => {
    const o = createOp(entry(1), REJECTED);
    expectSame([], [o], [o.row!]);
    const edit = updateOp(row, { amount: 1_00 }, REJECTED);
    expectSame([row], [edit], [edit.row!]);
    expectSame([row], [deleteOp(row, REJECTED)], [row]);
  });

  it('an edit of a row deleted elsewhere is listed but moves nothing', () => {
    const edit = updateOp(row, { amount: 1_00, date: '2026-12-15' }, GONE);
    expect(isGone(edit)).toBe(true);
    // Also with a later edit waiting behind it.
    const later = updateOp(edit.row!, { amount: 2_00 });
    for (const ops of [[edit], [edit, later]]) {
      const accounts = serverAccounts([]);
      expect(overlayAccounts(accounts, ops, 0, 'INR')).toBe(accounts);
      expect(overlaySpending(serverSpending([]), ops, 0)).toEqual(serverSpending([]));
      expect(overlayTransactions([], ops, 0, {}, [])).toHaveLength(1);
    }
  });

  it('a confirm handled on another device counts nowhere, nor does an edit behind it', () => {
    const HANDLED = {
      ...REJECTED,
      error: { code: 'CONFLICT', message: 'already handled', field: 'messageIds' },
    } satisfies Partial<OutboxOp>;
    const confirm = op('confirm', { entityId: row.id, row, messageIds: ['m1'], ...HANDLED });
    expect(isHandledElsewhere(confirm)).toBe(true);
    const accounts = serverAccounts([]);
    const edit = updateOp(row, { amount: 1_00 });
    for (const ops of [[confirm], [confirm, edit]]) {
      expect(overlayAccounts(accounts, ops, 0, 'INR')).toBe(accounts);
      expect(overlaySpending(serverSpending([]), ops, 0)).toEqual(serverSpending([]));
      expect(overlayTransactions([], ops, 0, {}, [])).toEqual([]);
      expect(overlayTransaction(row.id, undefined, ops, 0)).toBeUndefined();
    }
    // Any other refusal keeps counting until the owner decides, as an entry does.
    const locked = op('confirm', { entityId: row.id, row, messageIds: ['m1'], ...REJECTED });
    expect(isHandledElsewhere(locked)).toBe(false);
    expectSame([], [locked], [row]);
    // Only a confirm: the same field on another kind means something else.
    expect(isHandledElsewhere(createOp(entry(1), HANDLED))).toBe(false);
    // Discard drops it; nothing is sent.
    expect(discardOp([confirm], confirm.opId, { opId: 'd', createdAt: NOW })).toEqual([]);
  });
});

describe('overlayMessages', () => {
  const message = (id: string): RawMessage => ({
    id,
    channel: 'paste',
    sender: null,
    body: id,
    receivedAt: T0,
    utcOffset: null,
    latitude: null,
    longitude: null,
    status: 'pending',
    transactionId: null,
    decidedAt: null,
  });
  const messages = ['m1', 'm2', 'm3', 'm4'].map(message);
  const confirm = op('confirm', { entityId: uuid(1), messageIds: ['m1', 'm2'] });
  const ignored = op('ignore', {
    entityId: 'm3',
    messageIds: ['m3'],
    state: 'sent',
    ackedAt: 2000,
  });
  const statuses = (ops: OutboxOp[], fetchedAt: number) =>
    overlayMessages(messages, ops, fetchedAt).map((m) => m.status);

  it('shows the messages of a confirm or ignore as decided, until the data contains it', () => {
    expect(statuses([confirm, ignored], 1000)).toEqual([
      'confirmed',
      'confirmed',
      'ignored',
      'pending',
    ]);
    expect(statuses([confirm, ignored], 3000)).toEqual([
      'confirmed',
      'confirmed',
      'pending',
      'pending',
    ]);
    expect(overlayMessages(messages, [confirm], 0)[0]).toEqual({
      ...message('m1'),
      status: 'confirmed',
      transactionId: uuid(1),
      decidedAt: NOW,
    });
  });

  it('keeps those of any refused entry out, but handled elsewhere only until the next Inbox', () => {
    expect(statuses([{ ...confirm, ...REJECTED }], 3000)[0]).toBe('confirmed');
    const error = { code: 'CONFLICT', message: 'x', field: 'messageIds' };
    const handled = { ...confirm, ...REJECTED, error };
    expect(statuses([handled], 1000)[0]).toBe('confirmed');
    expect(statuses([handled], 1001)[0]).toBe('pending');
  });

  it('gives the same list back when nothing applies', () => {
    expect(overlayMessages(messages, [], 0)).toBe(messages);
    expect(overlayMessages(messages, [ignored], 3000)).toBe(messages);
  });
});

describe('overlayTransactions', () => {
  const day = (n: number, d: number, over: Partial<TransactionCreate> = {}) =>
    rowOf(n, { date: `2026-12-${String(d).padStart(2, '0')}`, ...over });
  const a = day(1, 20);
  const b = day(2, 15);
  const d = day(3, 10);
  const ids = (rows: Transaction[]) => rows.map((t) => t.id);

  it('sorts as the API does and tests the filters', () => {
    const o = createOp(entry(9, { date: '2026-12-15' }));
    expect(ids(overlayTransactions([a, b, d], [o], 0, {}, []))).toEqual([
      a.id,
      o.entityId,
      b.id,
      d.id,
    ]);
    expect(overlayTransactions([], [o], 0, { type: 'income' }, [])).toEqual([]);
  });

  it('an edit moves a row in and out of a filtered list', () => {
    const out = updateOp(a, { accountId: CARD });
    expect(overlayTransactions([a], [out], 0, { accountId: BANK }, [])).toEqual([]);
    expect(ids(overlayTransactions([], [out], 0, { accountId: CARD }, []))).toEqual([a.id]);
  });

  it('cuts to the limit, and never shows what sorts after a full list', () => {
    const newest = createOp(entry(9, { date: '2026-12-21' }));
    const oldest = createOp(entry(8, { date: '2026-12-02' }));
    const show = (ops: OutboxOp[], rows = [a, b], limit = 2) =>
      ids(overlayTransactions(rows, ops, 0, { limit }, []));
    expect(show([newest])).toEqual([newest.entityId, a.id]);
    expect(show([oldest])).toEqual([a.id, b.id]);
    // Rows the server cut would come between: the gap stays.
    expect(show([oldest, deleteOp(a)])).toEqual([b.id]);
    expect(show([updateOp(a, { date: '2026-12-02' })])).toEqual([b.id]);
    // The last row itself, edited in place, stays.
    expect(show([updateOp(b, { note: 'x' })])).toEqual([a.id, b.id]);
    // A list that isn't full has room.
    expect(show([oldest], [a, b], 3)).toEqual([a.id, b.id, oldest.entityId]);
  });

  it("the server's row wins over a waiting entry, and later edits apply to it", () => {
    const o = createOp(entry(1), UNKNOWN);
    const server = { ...o.row!, createdAt: T0, merchant: 'Server' };
    expect(overlayTransactions([server], [o], 0, {}, [])).toEqual([server]);
    const edit = updateOp(o.row!, { note: 'later' });
    expect(overlayTransactions([server], [o, edit], 0, {}, [])[0]).toMatchObject({
      merchant: 'Server',
      note: 'later',
    });
  });

  it("an edit keeps another device's change of another field", () => {
    const edit = updateOp(a, { note: 'phone' });
    const server = { ...a, amount: 999_00, baseAmount: 999_00 };
    expect(overlayTransactions([server], [edit], 0, {}, [])[0]).toMatchObject({
      note: 'phone',
      amount: 999_00,
      baseAmount: 999_00,
    });
  });

  it('one transaction: own operations only, null when deleted, undefined when unknown', () => {
    const o = createOp(entry(9));
    const detail = { ...a, sourceMessages: [] };
    expect(overlayTransaction(uuid(109), undefined, [o], 0)).toEqual(o.row);
    expect(overlayTransaction(a.id, detail, [o], 0)).toBe(detail);
    expect(overlayTransaction(a.id, detail, [updateOp(a, { note: 'n' })], 0)).toMatchObject({
      note: 'n',
      sourceMessages: [],
    });
    expect(overlayTransaction(a.id, detail, [deleteOp(a)], 0)).toBeNull();
    expect(overlayTransaction(a.id, undefined, [deleteOp(a, REJECTED)], 0)).toBeUndefined();
  });
});

describe('matchesTransactionQuery', () => {
  it.each(FILTER_CASES)('$name', ({ query, expected }) => {
    expect(selectTransactions(FILTER_ROWS, query, FILTER_CATEGORIES).map((t) => t.id)).toEqual(
      expected,
    );
  });

  it('ignores filters left empty, as the web app leaves them out of the request', () => {
    const empty = { q: '', merchant: '', month: undefined, accountId: undefined };
    expect(matchesTransactionQuery(FILTER_ROWS[0]!, empty, [])).toBe(true);
  });
});

describe('changedInput', () => {
  const before = rowOf(1, { merchant: 'Shop', note: 'n', labelIds: [TRIP] });

  it('keeps only what differs, with text as the server stores it', () => {
    const same = { ...entry(1), merchant: ' Shop ', note: 'n', labelIds: [TRIP], baseRate: null };
    expect(changedInput(same, before)).toEqual({});
    expect(changedInput({ ...same, amount: 1, note: ' ' }, before)).toEqual({
      amount: 1,
      note: null,
    });
    expect(changedInput({ merchant: undefined }, before)).toEqual({});
  });

  it('labels: compared as a set', () => {
    const two = { ...before, labels: [...before.labels, { id: EVENT, name: 'Event' }] };
    expect(changedInput({ labelIds: [EVENT, TRIP] }, two)).toEqual({});
    expect(changedInput({ labelIds: [TRIP] }, two)).toEqual({ labelIds: [TRIP] });
    expect(changedInput({ labelIds: [] }, two)).toEqual({ labelIds: [] });
  });

  it('a type change clears what the new type does not have', () => {
    expect(
      changedInput({ type: 'transfer', counterAccountId: CARD, categoryId: FOOD }, before),
    ).toEqual({ type: 'transfer', counterAccountId: CARD, categoryId: null });
  });

  it('a same-currency transfer opened and saved unchanged sends nothing', () => {
    const input = { type: 'transfer', counterAccountId: CARD, counterAmount: null } as const;
    expect(changedInput(entry(2, input), rowOf(2, input))).toEqual({});
  });

  it('an investment opened and saved unchanged sends nothing', () => {
    const trade = { type: 'investment', categoryId: null, folioId: uuid(31), quantity: 5 } as const;
    const row = rowOf(3, trade);
    expect(row.instrumentId).toBe(uuid(32));
    expect(changedInput({ ...entry(3, trade), instrumentId: null }, row)).toEqual({});
  });

  it('a given rate is sent when it differs, or with any other change', () => {
    const aed = rowOf(4, { accountId: DIRHAM, baseRate: 240_000_000_000 });
    expect(changedInput({ baseRate: 240_000_000_000 }, aed)).toEqual({});
    expect(changedInput({ baseRate: 1 }, aed)).toEqual({ baseRate: 1 });
    const moved = { accountId: DOLLAR, baseRate: 240_000_000_000 };
    expect(changedInput(moved, aed)).toEqual(moved);
  });
});

describe('buildRow', () => {
  it('fills in what the server would', () => {
    expect(rowOf(1, { merchant: ' Shop ', labelIds: [TRIP, EVENT, uuid(99)] })).toMatchObject({
      id: uuid(101),
      status: 'confirmed',
      source: 'manual',
      currency: 'INR',
      merchant: 'Shop',
      baseAmount: 420_00,
      baseRate: null,
      labels: [
        { id: EVENT, name: 'Event' },
        { id: TRIP, name: 'trip' },
      ],
      createdAt: T0,
      deletedAt: null,
    });
  });

  it("an edit keeps the row's own rate while the foreign currency is the same", () => {
    const aed = rowOf(1, { accountId: DIRHAM, amount: 100_00, baseRate: 200_000_000_000 });
    expect(aed.baseAmount).toBe(2_000_00);
    const row = (input: TransactionUpdate) => buildRow(input, aed, ctx);
    expect(row({ amount: 200_00 })).toMatchObject({ baseAmount: 4_000_00, createdAt: T0 });
    expect(row({ baseRate: 210_000_000_000 }).baseAmount).toBe(2_100_00);
    expect(row({ accountId: DOLLAR }).baseAmount).toBe(9_000_00);
    expect(row({ accountId: BANK })).toMatchObject({ baseRate: null, baseAmount: 100_00 });
  });

  it('refuses an account it does not know, and a new entry without an id', () => {
    expect(() => rowOf(1, { accountId: uuid(77) })).toThrow('Account not found');
    expect(() => rowOf(1, { type: 'transfer', counterAccountId: uuid(77) })).toThrow(
      'Account not found',
    );
    expect(() => buildRow(entry(1, { id: undefined }), null, ctx)).toThrow('id');
  });

  it('a row can be recorded again as a new entry', () => {
    const row = rowOf(1, { accountId: DIRHAM, labelIds: [TRIP], note: 'x' });
    const again = { ...inputFromRow(row), id: uuid(500) };
    expect(TransactionCreateSchema.safeParse(again).success).toBe(true);
    expect(buildRow(again, null, { ...ctx, now: T0 })).toEqual({ ...row, id: uuid(500) });
  });
});

describe('foldOp', () => {
  const server = rowOf(1);
  const make = {
    create: (over: Partial<OutboxOp>) => createOp(entry(1), over),
    confirm: (over: Partial<OutboxOp>) =>
      op('confirm', {
        entityId: server.id,
        messageIds: ['m1'],
        body: { messageIds: ['m1'], transaction: entry(1) },
        row: server,
        ...over,
      }),
    update: (over: Partial<OutboxOp>) => updateOp(server, { note: 'first' }, over),
    delete: (over: Partial<OutboxOp>) => deleteOp(server, over),
  };
  const states = { never: {}, rejected: REJECTED, unknown: UNKNOWN };
  type First = keyof typeof make;
  type State = keyof typeof states;

  // What is left after an edit or a delete follows each kind of operation.
  const table: [First, State, string[], string[]][] = [
    ['create', 'never', ['create'], []],
    ['create', 'rejected', ['create'], []],
    ['create', 'unknown', ['create', 'update'], ['create', 'delete']],
    ['confirm', 'never', ['confirm'], []],
    ['confirm', 'rejected', ['confirm'], []],
    ['confirm', 'unknown', ['confirm', 'update'], ['confirm', 'delete']],
    ['update', 'never', ['update'], ['delete']],
    ['update', 'rejected', ['update'], ['delete']],
    ['update', 'unknown', ['update', 'update'], ['update', 'delete']],
    ['delete', 'never', ['update'], ['delete']],
    ['delete', 'rejected', ['update'], ['delete']],
    ['delete', 'unknown', ['delete', 'update'], ['delete', 'delete']],
  ];

  it.each(table)('%s, %s: then an edit, then a delete', (kind, state, edited, deleted) => {
    const first = make[kind](states[state]);
    const other = createOp(entry(50));
    const ops = [first, other];
    const edit = updateOp(first.row ?? server, { amount: 9_00 });
    const afterEdit = foldOp(ops, edit);
    const own = (list: OutboxOp[]) => list.filter((o) => o.entityId === first.entityId);
    expect(own(afterEdit).map((o) => o.kind)).toEqual(edited);
    expect(own(afterEdit).at(-1)!.row!.amount).toBe(9_00);
    expect(own(foldOp(ops, deleteOp(first.row ?? server))).map((o) => o.kind)).toEqual(deleted);
    expect(afterEdit).toContain(other);
    if (edited.length === 1) {
      // Folded: the same operation, in the same place, ready to send.
      expect(afterEdit[0]).toMatchObject({ opId: first.opId, createdAt: first.createdAt });
      expect(neverAttempted(afterEdit[0]!)).toBe(true);
    } else {
      expect(afterEdit).toEqual([first, other, edit]);
    }
  });

  it('an edited entry is sent whole, with its id, and valid', () => {
    const first = createOp(entry(1, { merchant: 'Shop', labelIds: [TRIP] }));
    const [o] = foldOp([first], updateOp(first.row!, { amount: 9_00, note: 'n' }));
    expect(TransactionCreateSchema.parse(o!.body)).toMatchObject({
      id: uuid(101),
      amount: 9_00,
      note: 'n',
      merchant: 'Shop',
      labelIds: [TRIP],
    });
  });

  it('an edited confirm keeps its messages and event', () => {
    const [o] = foldOp([make.confirm({})], updateOp(server, { amount: 9_00 }));
    expect(o).toMatchObject({
      messageIds: ['m1'],
      body: { messageIds: ['m1'], transaction: { id: server.id, amount: 9_00 } },
    });
  });

  it('two edits become one difference from the server row', () => {
    const first = updateOp(server, { amount: 5_00, note: 'a' });
    const [o] = foldOp([first], updateOp(first.row!, { note: 'b', merchant: 'M' }));
    expect(o!.body).toEqual({ amount: 5_00, note: 'b', merchant: 'M' });
    expect(o!.before).toEqual(server);
    expect(TransactionUpdateSchema.safeParse(o!.body).success).toBe(true);
  });

  it('an edit undone before it was sent leaves nothing', () => {
    const first = updateOp(server, { amount: 5_00 });
    expect(foldOp([first], updateOp(first.row!, { amount: 420_00 }))).toEqual([]);
  });

  it('after a rejection the fields of the first try are sent again', () => {
    const first = updateOp(server, { amount: 5_00 }, REJECTED);
    const [o] = foldOp([first], updateOp(first.row!, { amount: 420_00, date: '2026-12-12' }));
    expect(o!.body).toEqual({ amount: 420_00, date: '2026-12-12' });
  });

  it('a received amount equal to the shown one is not lost when a transfer changes account', () => {
    const first = createOp(
      entry(1, { type: 'transfer', counterAccountId: CARD, categoryId: null, amount: 500_00 }),
    );
    const edit = updateOp(first.row!, { counterAccountId: DIRHAM, counterAmount: 500_00 });
    const [o] = foldOp([first], edit);
    expect(o!.body).toMatchObject({ counterAccountId: DIRHAM, counterAmount: 500_00 });
  });

  it('a typed rate is dropped when the foreign currency changes, and kept otherwise', () => {
    const typed = 240_000_000_000;
    const first = createOp(entry(1, { accountId: DIRHAM, baseRate: typed }));
    const send = (input: TransactionUpdate) =>
      foldOp([first], updateOp(first.row!, input))[0]!.body as TransactionCreate;
    expect(send({ amount: 1_00 }).baseRate).toBe(typed);
    expect(send({ accountId: DOLLAR }).baseRate).toBeNull();
    expect(send({ accountId: BANK }).baseRate).toBeNull();
    // The same for two edits of a saved row.
    const saved = rowOf(1);
    const e1 = updateOp(saved, { accountId: DIRHAM, baseRate: typed });
    const twice = (input: TransactionUpdate) =>
      foldOp([e1], updateOp(e1.row!, input))[0]!.body as TransactionUpdate;
    expect(twice({ note: 'x' }).baseRate).toBe(typed);
    expect(twice({ accountId: DOLLAR })).toEqual({ accountId: DOLLAR });
    const e2 = foldOp([{ ...e1, ...REJECTED }], updateOp(e1.row!, { accountId: DOLLAR }))[0]!;
    expect(e2.body).toEqual({ accountId: DOLLAR });
  });

  it('a rejected entry with an edit waiting behind it becomes one again', () => {
    const first = createOp(entry(1), REJECTED);
    const edit = updateOp(first.row!, { note: 'n' });
    const other = createOp(entry(50));
    const ops = [first, other, edit];
    const fixed = foldOp(ops, updateOp(edit.row!, { date: '2026-12-12' }));
    expect(fixed.map((o) => [o.kind, o.opId])).toEqual([
      ['create', first.opId],
      ['create', other.opId],
    ]);
    expect(fixed[0]!.body).toMatchObject({ note: 'n', date: '2026-12-12' });
    expect(foldOp(ops, deleteOp(edit.row!))).toEqual([other]);
  });

  it('an edit of a row deleted elsewhere stays rejected; a delete drops it', () => {
    const gone = make.update(GONE);
    const [o] = foldOp([gone], updateOp(gone.row!, { amount: 9_00 }));
    expect(isGone(o!)).toBe(true);
    expect(o!.row!.amount).toBe(9_00);
    expect(foldOp([gone], deleteOp(gone.row!))).toEqual([]);
  });

  it('follows a sent operation, and never folds into an unreadable one', () => {
    const sent = make.create({ state: 'sent', attempts: 1, ackedAt: 1 });
    expect(foldOp([sent], updateOp(server, { note: 'x' }))).toHaveLength(2);
    const [strange] = readOps([{ v: 9, opId: 'z', entityId: server.id, kind: 'create' }]);
    expect(foldOp([strange!], updateOp(server, { note: 'x' }))[0]).toBe(strange);
  });

  it('folding gives the same money as the two operations apart', () => {
    const first = createOp(entry(1, { accountId: DIRHAM }));
    const edit = updateOp(first.row!, { accountId: CARD, type: 'refund', date: '2026-12-08' });
    const apart = [{ ...first, ...UNKNOWN }, edit];
    expectSame([], apart, [edit.row!]);
    expectSame([], foldOp([first], edit), [edit.row!]);
  });
});

describe('discardOp', () => {
  const deletion = { opId: 'del', createdAt: NOW };
  const first = createOp(entry(1));
  const edit = updateOp(first.row!, { note: 'n' });
  const other = createOp(entry(50));

  it('drops an entry the server can not have, with what follows it', () => {
    expect(discardOp([first, other], first.opId, deletion)).toEqual([other]);
    const rejected = { ...first, ...REJECTED };
    expect(discardOp([rejected, other, edit], first.opId, deletion)).toEqual([other]);
  });

  it('sends a delete after an entry whose outcome is unknown', () => {
    const unknown = { ...first, ...UNKNOWN };
    const ops = discardOp([other, unknown, edit], first.opId, deletion);
    expect(ops.map((o) => o.kind)).toEqual(['create', 'create', 'delete']);
    expect(ops[2]).toMatchObject({ opId: 'del', entityId: first.entityId, before: first.row });
    expectSame([], ops, [other.row!]);
  });

  it('drops an edit, a delete and an ignore; an unknown id changes nothing', () => {
    for (const o of [updateOp(first.row!, { note: 'x' }, REJECTED), deleteOp(first.row!)]) {
      expect(discardOp([o, other], o.opId, deletion)).toEqual([other]);
    }
    const ignore = op('ignore', { entityId: 'm1', messageIds: ['m1'] });
    expect(discardOp([ignore], ignore.opId, deletion)).toEqual([]);
    expect(discardOp([other], 'nope', deletion)).toEqual([other]);
  });
});

describe('sending', () => {
  const a = createOp(entry(1));
  const b = createOp(entry(2));

  it('goes in order, one per transaction, and skips behind an unsent one', () => {
    const edit = updateOp(a.row!, { note: 'n' });
    expect(nextOp([a, edit, b], 0)).toBe(a);
    expect(nextOp([a, edit, b], 0, { tried: new Set([a.opId]) })).toBe(b);
    const blocked = { ...a, ...REJECTED };
    expect(nextOp([blocked, edit, b], 0)).toBe(b);
    expect(nextOp([blocked, edit], 0)).toBeUndefined();
    const sent = { ...a, state: 'sent', ackedAt: 1 } as const;
    expect(nextOp([sent, edit], 0)).toBe(edit);
  });

  it('waits 5 s, 15 s, 60 s, then 5 min', () => {
    expect([0, 1, 2, 3, 4, 40].map(retryDelay)).toEqual([
      0, 5_000, 15_000, 60_000, 300_000, 300_000,
    ]);
  });

  it('respects the backoff unless forced, and leaves a running request alone', () => {
    const running = startAttempt(a, 1_000);
    expect(running).toMatchObject({ attempts: 1, lastAttemptAt: 1_000, error: null });
    expect(nextOp([running], 1_000 + IN_FLIGHT_MS - 1, { force: true })).toBeUndefined();
    expect(nextOp([running], 1_000 + IN_FLIGHT_MS)).toBe(running);
    const failed = settleOp(running, { status: 0 }, 2_000);
    expect(nextOp([failed], 5_999)).toBeUndefined();
    expect(nextOp([failed], 5_999, { force: true })).toBe(failed);
    expect(nextOp([failed], 6_000)).toBe(failed);
    // The device's clock was set back.
    expect(nextOp([failed], 500)).toBe(failed);
  });

  it('nextDueAt: the earliest time something can be sent', () => {
    const failed = settleOp(startAttempt(a, 1_000), { status: 503 }, 1_500);
    expect(nextDueAt([])).toBeNull();
    expect(nextDueAt([{ ...a, ...REJECTED }])).toBeNull();
    expect(nextDueAt([failed])).toBe(6_000);
    expect(nextDueAt([failed, b])).toBe(0);
    const login = settleOp(startAttempt(a, 1_000), { status: 401 }, 1_500);
    expect(nextDueAt([login])).toBe(6_000);
  });

  it.each([
    ['create', { status: 201 }, 'sent', false],
    ['create', { status: 200 }, 'sent', false],
    ['delete', { status: 204 }, 'sent', false],
    ['create', { status: 400, code: 'VALIDATION_ERROR' }, 'rejected', false],
    ['update', { status: 404, code: 'NOT_FOUND' }, 'rejected', false],
    ['confirm', { status: 404, code: 'NOT_FOUND' }, 'rejected', false],
    ['confirm', { status: 409, code: 'CONFLICT' }, 'rejected', false],
    ['create', { status: 413 }, 'rejected', false],
    ['delete', { status: 404, code: 'NOT_FOUND' }, 'sent', false],
    ['delete', { status: 409, code: 'CONFLICT' }, 'rejected', false],
    ['ignore', { status: 404, code: 'NOT_FOUND' }, 'sent', false],
    ['ignore', { status: 409, code: 'CONFLICT' }, 'sent', false],
    ['create', { status: 0, code: 'NETWORK' }, 'unknown', true],
    ['create', { status: 408 }, 'unknown', true],
    ['create', { status: 429 }, 'unknown', true],
    ['create', { status: 500, code: 'INTERNAL' }, 'unknown', false],
    ['create', { status: 503 }, 'unknown', false],
    ['create', { status: 200, code: 'INTERNAL' }, 'unknown', true],
    ['create', { status: 401 }, 'login', true],
    ['create', { status: 0, code: 'SESSION_EXPIRED' }, 'login', true],
    ['create', { status: 200, code: 'SESSION_EXPIRED' }, 'login', true],
  ] as const)('%s answered %o: %s, run ends: %s', (kind, answer, outcome, ends) => {
    expect(classifyAnswer(kind, answer)).toBe(outcome);
    expect(endsRun(answer)).toBe(ends);
  });

  it('settles: sent, rejected with its reason, unknown, and an expired login', () => {
    const running = startAttempt(a, 1_000);
    expect(settleOp(running, { status: 201 }, 1_200)).toMatchObject({
      state: 'sent',
      ackedAt: 1_200,
      error: null,
    });
    const rejected = settleOp(
      running,
      { status: 400, code: 'VALIDATION_ERROR', message: 'Closed', field: 'accountId' },
      1_200,
    );
    expect(rejected).toMatchObject({
      state: 'rejected',
      error: { code: 'VALIDATION_ERROR', message: 'Closed', field: 'accountId' },
    });
    expect(neverAttempted(retryOp(rejected))).toBe(true);
    expect(retryOp(running)).toBe(running);
    expect(settleOp(running, { status: 0 }, 1_200)).toMatchObject({
      state: 'waiting',
      attempts: 1,
      error: { code: 'NETWORK' },
    });
    // Nothing was processed: it can still be changed on the device.
    expect(neverAttempted(settleOp(running, { status: 401 }, 1_200))).toBe(true);
  });

  it('needs attention when rejected, or after repeated server errors', () => {
    const tried = { ...a, attempts: ATTENTION_ATTEMPTS };
    expect(needsAttention({ ...a, ...REJECTED })).toBe(true);
    expect(needsAttention(settleOp(tried, { status: 500 }, 1))).toBe(true);
    expect(needsAttention(settleOp(tried, { status: 0, code: 'NETWORK' }, 1))).toBe(false);
    expect(needsAttention(settleOp(startAttempt(a, 1), { status: 500 }, 1))).toBe(false);
    expect(needsAttention(a)).toBe(false);
  });
});

describe('readOps', () => {
  it('reads what it wrote', () => {
    const ops = [createOp(entry(1)), deleteOp(rowOf(2), REJECTED)];
    expect(readOps(JSON.parse(JSON.stringify(ops)))).toEqual(ops);
    expect(readOps(undefined)).toEqual([]);
  });

  it('keeps an unknown version, rejected, and gives it back to the version that knows it', () => {
    const mine = createOp(entry(1));
    const newer = { ...createOp(entry(2)), v: 2, extra: 'kept' };
    const [first, strange] = readOps([mine, newer]);
    expect(first).toBe(mine);
    expect(strange).toMatchObject({
      opId: newer.opId,
      entityId: newer.entityId,
      kind: 'create',
      state: 'rejected',
      body: newer,
    });
    expect(isUnreadable(strange!)).toBe(true);
    // Stable when stored and read again, by this version…
    const again = readOps(JSON.parse(JSON.stringify([first, strange])));
    expect(again).toEqual([first, strange]);
    // …and whole again for the version that knows it (here: a body this version can read).
    expect(readOps([{ ...strange, body: mine }])).toEqual([mine]);
    // Never sent, folded or counted.
    expect(nextOp([strange!], 1e15, { force: true })).toBeUndefined();
    expect(retryOp(strange!)).toBe(strange);
    expect(overlayTransactions([], [strange!], 0, {}, [])).toEqual([]);
    const accounts = serverAccounts([]);
    expect(overlayAccounts(accounts, [strange!], 0, 'INR')).toBe(accounts);
  });

  it('keeps what makes no sense at all', () => {
    expect(readOps(['text', null, { kind: 'explode' }]).map((o) => [o.opId, o.body])).toEqual([
      ['unreadable-0', 'text'],
      ['unreadable-1', null],
      ['unreadable-2', { kind: 'explode' }],
    ]);
    expect(readOps({ odd: true })).toHaveLength(1);
  });
});
