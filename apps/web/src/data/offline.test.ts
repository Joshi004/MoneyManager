import {
  addMonths,
  currentMonth,
  newOp,
  type Transaction,
  type TransactionCreate,
  type TransactionQuery,
} from '@mm/core';
import { QueryClient, type UseQueryResult } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Api from './api';
import { ApiError, request } from './api';
import { keys } from './keys';
import {
  asWindow,
  cachedTransaction,
  checkEntry,
  entryRow,
  heldWindow,
  ledgerFetchedAt,
  listFromWindow,
  outOfReach,
  warmOffline,
} from './offline';
import { currentTransactions, newEntry } from './transactions';

vi.mock('./api', async (original) => ({
  ...(await original<typeof Api>()),
  request: vi.fn((_method: string, path: string) =>
    Promise.resolve(path === '/settings' ? { baseCurrency: 'INR' } : []),
  ),
}));

const MONTH = currentMonth();
const PREVIOUS = addMonths(MONTH, -1);
const START = `${addMonths(MONTH, -2)}-01`;

const ACCOUNTS = [
  { id: 'bank', name: 'Bank', currency: 'INR', status: 'active' },
  { id: 'old', name: 'Old bank', currency: 'INR', status: 'closed' },
  { id: 'dirham', name: 'Dirham', currency: 'AED', status: 'active' },
].map((a) => ({ ...a, openingDate: '2026-01-01', deletedAt: null, balance: 0 }));
const CATEGORY = { id: 'food', name: 'Food', kind: 'expense', parentId: null, isSystem: false };

let qc: QueryClient;
beforeEach(() => {
  qc = new QueryClient();
  qc.setQueryData(keys.accounts, ACCOUNTS);
  qc.setQueryData(
    keys.categories,
    [CATEGORY, { ...CATEGORY, id: 'salary', name: 'Salary', kind: 'income' }].map((c) => ({
      ...c,
      archivedAt: null,
      deletedAt: null,
    })),
  );
  qc.setQueryData(keys.months, [{ month: PREVIOUS, status: 'locked' }]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.mocked(request).mockClear();
});

const entry = (id: string, over: Partial<TransactionCreate> = {}): TransactionCreate => ({
  id,
  type: 'expense',
  date: `${MONTH}-01`,
  accountId: 'bank',
  amount: 100_00,
  categoryId: 'food',
  ...over,
});
const row = (id: string, over: Partial<TransactionCreate> = {}): Transaction =>
  entryRow(qc, entry(id, over), null);

describe('currentTransactions: what Confirm compares with (SPEC §6.7, v0.62)', () => {
  const dates = { from: `${MONTH}-01`, to: `${MONTH}-05` };
  const around = { ...dates, limit: 1000 };
  const check = async () => (await currentTransactions(qc, dates)).map((t) => t.id);
  beforeEach(() => qc.setQueryData(keys.transactions(around), [row('stored')]));
  afterEach(() => vi.unstubAllGlobals());

  it("online: the server's list, which the screens get too", async () => {
    vi.stubGlobal('navigator', { onLine: true });
    vi.mocked(request).mockResolvedValueOnce([row('theirs')]);
    expect(await check()).toEqual(['theirs']);
    expect(qc.getQueryData(keys.transactions(around))).toMatchObject([{ id: 'theirs' }]);
    // It gives up in time rather than hold the entry back.
    expect(vi.mocked(request).mock.calls[0]![2]).toMatchObject({ timeoutMs: 4_000 });
  });

  it('without an answer: what is stored', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    vi.mocked(request).mockRejectedValueOnce(new ApiError(0, 'NETWORK', ''));
    expect(await check()).toEqual(['stored']);
  });

  it('offline: nothing is asked; the offline window when it is newer than the list', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(await check()).toEqual(['stored']);
    qc.setQueryData(
      keys.offlineWindow(START),
      { from: START, rows: [row('kept'), row('before', { date: `${PREVIOUS}-03` })] },
      { updatedAt: Date.now() + 1000 },
    );
    expect(await check()).toEqual(['kept']);
    expect(request).not.toHaveBeenCalled();
  });

  it("offline: any newer list that holds these dates in full, as the Inbox's own", async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const cache = (query: TransactionQuery, id: string, later: number) =>
      qc.setQueryData(keys.transactions(query), [row(id)], { updatedAt: Date.now() + later });
    cache({ from: `${PREVIOUS}-01`, to: `${MONTH}-20`, limit: 1000 }, 'wider', 1000);
    expect(await check()).toEqual(['wider']);
    // Newer, but filtered, too short, or cut at its limit.
    cache({ ...dates, accountId: 'bank' }, 'filtered', 2000);
    cache({ from: `${MONTH}-02`, to: `${MONTH}-20` }, 'short', 3000);
    cache({ ...dates, limit: 1 }, 'cut', 4000);
    expect(await check()).toEqual(['wider']);
  });
});

describe('the offline window', () => {
  it('starts after its oldest day when the answer was cut', () => {
    const rows = [row('a', { date: '2026-12-05' }), row('b', { date: '2026-11-30' })];
    expect(asWindow('2026-10-01', rows, 3).from).toBe('2026-10-01');
    expect(asWindow('2026-10-01', rows, 2).from).toBe('2026-12-01');
  });

  it('answers a list only when it holds all of it', () => {
    const rows = [
      row('new', { date: `${MONTH}-01`, note: 'tea' }),
      row('old', { date: `${PREVIOUS}-03` }),
    ];
    const list = (query: TransactionQuery, ops: Parameters<typeof listFromWindow>[2] = []) =>
      listFromWindow({ data: { from: START, rows }, dataUpdatedAt: 1000 }, query, ops, [])?.map(
        (t) => t.id,
      );
    expect(list({ month: MONTH })).toEqual(['new']);
    expect(list({ from: `${PREVIOUS}-01`, to: `${PREVIOUS}-28` })).toEqual(['old']);
    expect(list({ month: MONTH, q: 'TEA' })).toEqual(['new']);
    expect(list({ month: addMonths(MONTH, -3) })).toBeUndefined();
    expect(list({ from: '2020-01-01' })).toBeUndefined();
    // "The last 50" for the Add form: what there is; an older month stays unanswered.
    const held = { data: { from: START, rows }, dataUpdatedAt: 1000 };
    expect(listFromWindow(held, { limit: 50 }, [], [])).toBeUndefined();
    expect(listFromWindow(held, { limit: 50 }, [], [], true)).toHaveLength(2);
    expect(listFromWindow(held, { from: '2020-01-01' }, [], [], true)).toBeUndefined();
    // Without a start: complete once the limit is reached.
    expect(list({ limit: 2 })).toEqual(['new', 'old']);
    expect(list({ limit: 50 })).toBeUndefined();
    // Waiting entries are part of it.
    const op = newOp({
      opId: 'op',
      kind: 'create',
      entityId: 'mine',
      createdAt: '',
      row: row('mine'),
    });
    expect(list({ month: MONTH }, [op])?.sort()).toEqual(['mine', 'new']);
  });

  it('is fetched with the rest of the offline copy, and again only when old or changed', async () => {
    vi.useFakeTimers();
    const calls = () => vi.mocked(request).mock.calls.map(([, path]) => path);
    const last = keys.offlineWindow(`${addMonths(MONTH, -3)}-01`);
    qc.setQueryData(last, { from: '', rows: [] });
    // Accounts and months are already here and fresh.
    await warmOffline(qc, 0);
    expect(calls().sort()).toEqual([
      '/category-limits',
      // The dirham account's, to value a foreign entry; the base currency needs none.
      '/fx/rate',
      '/labels',
      '/settings',
      '/spending',
      '/transactions',
    ]);
    expect(vi.mocked(request)).toHaveBeenCalledWith('GET', '/transactions', {
      query: { from: START, limit: 1000 },
    });
    expect(vi.mocked(request)).toHaveBeenCalledWith('GET', '/fx/rate', {
      query: { from: 'AED', to: 'INR' },
    });
    expect(heldWindow(qc)?.data).toEqual({ from: START, rows: [] });
    // Last month's window is dropped once this month's is here.
    expect(qc.getQueryData(last)).toBeUndefined();

    vi.mocked(request).mockClear();
    await warmOffline(qc, 0);
    expect(calls()).toEqual([]);
    const changedAt = Date.now();
    expect(ledgerFetchedAt(qc)).toBeLessThanOrEqual(changedAt);
    vi.advanceTimersByTime(1000);
    await warmOffline(qc, changedAt);
    expect(calls()).toHaveLength(7);
    expect(ledgerFetchedAt(qc)).toBeGreaterThan(changedAt);
  });
});

describe('a transaction on the device', () => {
  it('comes from the newest answer that holds it', () => {
    const at = (updatedAt: number) => ({ updatedAt });
    qc.setQueryData(keys.transactions({ limit: 5 }), [row('a', { note: 'list' })], at(2000));
    qc.setQueryData(keys.transaction('a'), row('a', { note: 'one' }), at(1000));
    qc.setQueryData(
      keys.offlineWindow(START),
      { from: START, rows: [row('a', { note: 'window' }), row('b')] },
      at(1500),
    );
    // A statement review has another shape and is never read.
    qc.setQueryData(['transactions', 'statement', 'bank'], { ledger: [] }, at(3000));
    expect(cachedTransaction(qc, 'a')).toMatchObject({ row: { note: 'list' }, at: 2000 });
    expect(cachedTransaction(qc, 'b')?.at).toBe(1500);
    expect(cachedTransaction(qc, 'c')).toBeUndefined();
  });
});

describe('an entry saved offline is checked first', () => {
  const check = (over: Partial<TransactionCreate>, before: Transaction | null = null) =>
    checkEntry(qc, row('a', over), before);

  it.each<[string, Partial<TransactionCreate>, RegExp, string | undefined]>([
    ['a locked month', { date: `${PREVIOUS}-10` }, /is locked\. Unlock it to change/, undefined],
    ['a closed account', { accountId: 'old' }, /Old bank is closed/, 'accountId'],
    ['a date before the opening', { date: '2025-12-31' }, /opening date/, 'date'],
    ['no exchange rate', { accountId: 'dirham' }, /Enter how much 1 AED is in INR/, 'baseRate'],
  ])('%s is refused', (_name, over, message, field) => {
    let error: unknown;
    try {
      check(over);
    } catch (err) {
      error = err;
    }
    expect(error).toMatchObject({ message: expect.stringMatching(message) });
    expect((error as { field?: string }).field).toBe(field);
  });

  it('accepts a good one, and values a foreign one at the cached rate', () => {
    expect(() => check({})).not.toThrow();
    const rate = { fresh: true, rateScaled: 24 * 10 ** 10 };
    qc.setQueryData(keys.fxRate('AED', 'INR'), rate);
    expect(() => check({ accountId: 'dirham' })).not.toThrow();
    expect(row('a', { accountId: 'dirham', amount: 10_00 }).baseAmount).toBe(240_00);
    qc.setQueryData(keys.fxRate('AED', 'INR'), { ...rate, fresh: false });
    expect(() => check({ accountId: 'dirham' })).toThrow(/Enter how much/);
  });

  it('a transaction in a locked month can be neither moved out nor deleted', () => {
    const locked = row('a', { date: `${PREVIOUS}-10` });
    expect(() => check({}, locked)).toThrow(/is locked/);
    expect(() => checkEntry(qc, null, locked)).toThrow(/is locked/);
  });
});

describe('an entry with an owed part, saved offline (SPEC §6.2 Owed)', () => {
  const owed = (id: string, over: object = {}) => ({
    ...ACCOUNTS[0]!,
    id,
    name: 'Test Co',
    type: 'lent',
    openingBalance: 0,
    openingDate: `${MONTH}-01`,
    ...over,
  });
  beforeEach(() => {
    qc.setQueryData(keys.accounts, [
      ...ACCOUNTS,
      owed('co'),
      owed('closed', { name: 'Acme Homes', status: 'closed' }),
      owed('aed', { currency: 'AED' }),
      owed('opened', { name: 'Asha', openingBalance: 5_00 }),
    ]);
  });
  const save = (over: Partial<TransactionCreate>) => {
    const made = newEntry(qc, entry('a', over));
    made.check();
    return made;
  };
  const part = (accountId: string, amount = 40_00) => ({ part: { accountId, amount } });

  it.each<[string, Partial<TransactionCreate>, RegExp, string]>([
    ['no such balance', part('nobody'), /Choose who owes you/, 'part.accountId'],
    ['a closed balance', part('closed'), /Acme Homes is closed/, 'part.accountId'],
    ['a balance in another currency', part('aed'), /is in AED/, 'part.accountId'],
    ['more than the payment', part('co', 100_01), /more than the payment/, 'part.amount'],
    [
      'all of an income',
      { type: 'income', categoryId: 'salary', ...part('co', 100_00) },
      /record a transfer/,
      'part.amount',
    ],
    [
      'a date before a balance that began with money',
      { ...part('opened'), date: `${addMonths(MONTH, -2)}-10` },
      /before Asha's opening date/,
      'date',
    ],
  ])('%s is refused at its field', (_name, over, message, field) => {
    let error: unknown;
    try {
      save(over);
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: expect.stringMatching(message), field });
  });

  it('is accepted, with an id for the linked entry, also before the balance began', () => {
    const { input, row: made } = save({ ...part('co'), date: `${addMonths(MONTH, -2)}-10` });
    expect(input.part!.id).toBeTruthy();
    expect(made!.part).toEqual({
      id: input.part!.id,
      accountId: 'co',
      amount: 40_00,
      note: null,
      currency: 'INR',
      baseAmount: 40_00,
    });
    // The same for an entry paid from the balance.
    expect(() => save({ accountId: 'co', date: `${addMonths(MONTH, -2)}-10` })).not.toThrow();
  });

  it('a new balance is known to the entry that creates it; a known name is not made again', () => {
    const newOwed = { id: 'ravi', name: 'Ravi', currency: 'INR' };
    const { input, row: made } = save({ ...part('ravi'), newOwed });
    expect(input.newOwed).toEqual(newOwed);
    expect(made!.part!.accountId).toBe('ravi');
    expect(save({ type: 'transfer', counterAccountId: 'ravi', newOwed }).row).toMatchObject({
      counterAccountId: 'ravi',
      counterAmount: 100_00,
    });
    const again = save({ ...part('co-2'), newOwed: { ...newOwed, id: 'co-2', name: 'TEST co ' } });
    expect(again.input.newOwed).toBeUndefined();
    expect(again.row!.part!.accountId).toBe('co');
  });
});

describe('out of reach', () => {
  const query = (over: Record<string, unknown>) =>
    outOfReach({
      data: undefined,
      isPlaceholderData: false,
      error: null,
      errorUpdatedAt: 0,
      ...over,
    } as unknown as UseQueryResult<unknown>);
  const network = new ApiError(0, 'NETWORK', '');

  it('is a query with nothing loaded that got no answer, or an expired login', () => {
    expect(query({ error: network, errorUpdatedAt: 1 })).toBe(true);
    expect(query({ error: new ApiError(401, 'SESSION_EXPIRED', ''), errorUpdatedAt: 1 })).toBe(
      true,
    );
    // While it tries again, also behind the previous list.
    expect(query({ errorUpdatedAt: 1 })).toBe(true);
    expect(query({ errorUpdatedAt: 1, data: [], isPlaceholderData: true })).toBe(true);
  });

  it('is not the first load, loaded data, or an error the server gave', () => {
    expect(query({})).toBe(false);
    expect(query({ data: [], error: network, errorUpdatedAt: 1 })).toBe(false);
    expect(query({ error: new ApiError(500, 'INTERNAL', ''), errorUpdatedAt: 1 })).toBe(false);
  });
});
