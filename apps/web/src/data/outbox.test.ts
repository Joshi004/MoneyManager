import {
  buildRow,
  changedInput,
  currentMonth,
  newOp,
  type OutboxOp,
  type Transaction,
  type TransactionCreate,
  type TransactionUpdate,
} from '@mm/core';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Api from './api';
import { keys } from './keys';

/** The device's disk, the server and the browser, shared by the "tabs" of a test. */
const world = vi.hoisted(() => ({
  disk: undefined as unknown,
  diskFails: false,
  /** The next answers to writes; `ok` when empty. */
  answers: [] as (
    | 'ok'
    | 'lost'
    | 'down'
    | { status: number; code?: string; message?: string; field?: string }
    | (() => Promise<void>)
  )[],
  writes: [] as string[],
  reads: [] as string[],
  rows: new Map<string, Record<string, unknown>>(),
  /** Messages the server has as decided. */
  decided: new Set<string>(),
  /** The server's accounts besides the bank. */
  owed: [] as object[],
}));

vi.mock('idb-keyval', () => {
  const fail = () => {
    if (world.diskFails) throw new Error('Connection to Indexed Database server lost');
  };
  return {
    createStore: () => null,
    get: async () => {
      fail();
      return structuredClone(world.disk);
    },
    update: async (_key: string, updater: (old: unknown) => unknown) => {
      fail();
      world.disk = structuredClone(updater(structuredClone(world.disk)));
    },
    set: async () => {},
    del: async () => {},
  };
});

vi.mock('./api', async (original) => {
  const actual = await original<typeof Api>();
  const noAnswer = () => new actual.ApiError(0, 'NETWORK', "Can't reach the server.");
  return {
    ...actual,
    request: async (method: string, path: string, options: { body?: unknown } = {}) => {
      // An answer takes time; the test's clock doesn't move by itself.
      vi.setSystemTime(Date.now() + 1);
      if (method === 'GET') {
        world.reads.push(path);
        if (!navigator.onLine) throw noAnswer();
        if (path === '/transactions') {
          return [...world.rows.values()].filter((t) => t.deletedAt === null);
        }
        return path === '/accounts' ? [ACCOUNT, ...world.owed] : [];
      }
      const about = options.body as { messageIds?: string[]; transaction?: TransactionCreate };
      const messageIds = about?.messageIds ?? [];
      const body = about?.transaction ?? (options.body as TransactionCreate);
      const id = body?.id ?? messageIds[0] ?? path.split('/')[2] ?? '';
      world.writes.push(`${method} ${id}`);
      const answer = world.answers.shift() ?? 'ok';
      if (typeof answer === 'function') await answer();
      if (answer === 'down') throw noAnswer();
      if (typeof answer === 'object') {
        if (answer.status === 401) {
          (await import('./session')).markSessionExpired();
          throw new actual.ApiError(401, 'SESSION_EXPIRED', 'Session expired');
        }
        const { status, code = 'INTERNAL', message = 'Refused', field } = answer;
        throw new actual.ApiError(status, code as 'INTERNAL', message, field);
      }
      const known = world.rows.get(id);
      if (messageIds.length > 0 && !known) {
        if (messageIds.some((m) => world.decided.has(m))) {
          throw new actual.ApiError(409, 'CONFLICT', 'Already handled', 'messageIds');
        }
        for (const m of messageIds) world.decided.add(m);
      }
      if (method === 'POST' && !known && path !== '/inbox/ignore') world.rows.set(id, { ...row(body) });
      if (method === 'PATCH') {
        if (!known) throw new actual.ApiError(404, 'NOT_FOUND', 'Transaction not found');
        world.rows.set(id, { ...known, ...body });
      }
      if (method === 'DELETE') world.rows.set(id, { ...known, deletedAt: 'now' });
      if (answer === 'lost') throw noAnswer();
      return world.rows.get(id);
    },
  };
});

const ACCOUNT = {
  id: 'bank',
  name: 'Bank',
  status: 'active',
  currency: 'INR',
  openingDate: '2026-01-01',
  deletedAt: null,
  balance: 1_000_00,
};
const TODAY = `${currentMonth()}-01`;
const entry = (id: string, over: Partial<TransactionCreate> = {}): TransactionCreate => ({
  id,
  type: 'expense',
  date: TODAY,
  accountId: 'bank',
  amount: 420_00,
  categoryId: 'food',
  ...over,
});
const row = (input: TransactionCreate, before: Transaction | null = null): Transaction =>
  buildRow(input, before, {
    now: '2026-12-10T08:00:00.000Z',
    baseCurrency: 'INR',
    accounts: [ACCOUNT],
    labels: [],
  });

let seq = 0;
const op = (fields: Partial<OutboxOp> & Pick<OutboxOp, 'kind' | 'entityId'>) =>
  newOp({ opId: `op-${++seq}`, createdAt: '2026-12-10T08:00:00.000Z', ...fields });
const createOp = (id: string, over: Partial<TransactionCreate> = {}) =>
  op({ kind: 'create', entityId: id, body: entry(id, over), row: row(entry(id, over)) });
const updateOp = (before: Transaction, input: TransactionUpdate) =>
  op({
    kind: 'update',
    entityId: before.id,
    body: changedInput(input, before),
    row: row(input as TransactionCreate, before),
    before,
  });
const confirmOp = (id: string, ...messageIds: string[]) =>
  op({
    kind: 'confirm',
    entityId: id,
    messageIds,
    body: { messageIds, transaction: entry(id) },
    row: row(entry(id)),
  });
const ignoreOp = (...messageIds: string[]) =>
  op({ kind: 'ignore', entityId: messageIds[0]!, messageIds, body: { messageIds } });
const deleteOp = (before: Transaction) => op({ kind: 'delete', entityId: before.id, before });

const stored = () => (world.disk ?? []) as OutboxOp[];
const states = () => stored().map((o) => `${o.kind} ${o.entityId} ${o.state} ${o.attempts}`);
const saved = () => [...world.rows.values()].filter((t) => t.deletedAt === null).map((t) => t.id);

/** Tabs share one Web Lock and one channel. */
let held = false;
let channels: { onmessage: (() => void) | null }[] = [];
let events: EventTarget;
const online = async (value: boolean) => {
  vi.stubGlobal('navigator', { ...navigator, onLine: value });
  events.dispatchEvent(new Event(value ? 'online' : 'offline'));
  await vi.advanceTimersByTimeAsync(0);
};

async function openTab() {
  vi.resetModules();
  const outbox = await import('./outbox');
  const client = new QueryClient();
  client.setQueryData(keys.accounts, [ACCOUNT]);
  // The shell shows the Inbox's badge on every page, so it is always being watched.
  new QueryObserver(client, {
    queryKey: keys.inbox,
    queryFn: async () => (await import('./api')).request('GET', '/inbox'),
  }).subscribe(() => {});
  outbox.startOutbox(client);
  outbox.keepOfflineCopy(client);
  await vi.advanceTimersByTimeAsync(0);
  return { ...outbox, client };
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(world, { disk: undefined, diskFails: false, answers: [], writes: [], reads: [] });
  world.rows.clear();
  world.decided.clear();
  world.owed = [];
  held = false;
  channels = [];
  events = new EventTarget();
  vi.stubGlobal('window', events);
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), { visibilityState: 'visible' as const }),
  );
  vi.stubGlobal('navigator', {
    onLine: true,
    locks: {
      request: async (_name: string, _options: unknown, run: (lock: object | null) => unknown) => {
        if (held) return run(null);
        held = true;
        try {
          return await run({});
        } finally {
          held = false;
        }
      },
    },
  });
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      onmessage: (() => void) | null = null;
      constructor() {
        channels.push(this);
      }
      postMessage() {
        for (const c of channels) if (c !== this) queueMicrotask(() => c.onmessage?.());
      }
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('saving online', () => {
  it('stores the entry with its attempt before the request, and sends it once', async () => {
    const tab = await openTab();
    let onDisk: string[] = [];
    world.answers.push(async () => void (onDisk = states()));
    expect(await tab.saveOp(createOp('a'))).toEqual({ id: 'a', queued: false });
    expect(onDisk).toEqual(['create a waiting 1']);
    expect(states()).toEqual(['create a sent 1']);
    expect(world.writes).toEqual(['POST a']);
  });

  it.each([400, 404, 409])('a %i goes to the form and the entry is not kept', async (status) => {
    const tab = await openTab();
    world.answers.push({ status, code: 'CONFLICT', message: 'Locked', field: 'date' });
    await expect(tab.saveOp(createOp('a'))).rejects.toMatchObject({
      status,
      message: 'Locked',
      field: 'date',
    });
    expect(stored()).toEqual([]);
  });

  it.each([
    ['no answer', 'down' as const],
    ['a 408', { status: 408 }],
    ['a 429', { status: 429 }],
    ['a 500', { status: 500 }],
  ])('%s: the entry waits and is sent again', async (_name, answer) => {
    const tab = await openTab();
    world.answers.push(answer);
    expect(await tab.saveOp(createOp('a'))).toEqual({ id: 'a', queued: true });
    expect(states()).toEqual(['create a waiting 1']);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(world.writes).toEqual(['POST a', 'POST a']);
    expect(saved()).toEqual(['a']);
  });

  it('a lost answer: sent again with the same id, one record', async () => {
    const tab = await openTab();
    world.answers.push('lost');
    expect(await tab.saveOp(createOp('a'))).toMatchObject({ queued: true });
    expect(saved()).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(world.writes).toEqual(['POST a', 'POST a']);
    expect(saved()).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(stored()).toEqual([]);
  });

  it('an expired login keeps the entry, uncounted, and stops asking', async () => {
    const tab = await openTab();
    world.answers.push({ status: 401 });
    expect(await tab.saveOp(createOp('a'))).toMatchObject({ queued: true });
    expect(states()).toEqual(['create a waiting 0']);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(world.writes).toHaveLength(1);
    // After "Log in again" the page is loaded anew.
    await openTab();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(saved()).toEqual(['a']);
    expect(stored()).toEqual([]);
  });

  it('IndexedDB fails: sent without it; without an answer the form keeps the entry', async () => {
    const tab = await openTab();
    world.diskFails = true;
    expect(await tab.saveOp(createOp('a'))).toEqual({ id: 'a', queued: false });
    world.answers.push('down');
    await expect(tab.saveOp(createOp('b'))).rejects.toThrow("This device couldn't store the entry");
    await online(false);
    await expect(tab.saveOp(createOp('c'))).rejects.toThrow("This device couldn't store the entry");
    expect(saved()).toEqual(['a']);
  });
});

describe('saving offline', () => {
  it('waits on the device, survives a restart and is sent when the connection is back', async () => {
    let tab = await openTab();
    await online(false);
    expect(await tab.saveOp(createOp('a'))).toEqual({ id: 'a', queued: true });
    expect(world.writes).toEqual([]);
    events = new EventTarget();
    vi.stubGlobal('window', events);
    tab = await openTab();
    const synced = vi.fn();
    tab.onOutboxSynced(synced);
    await online(true);
    expect(world.writes).toEqual(['POST a']);
    expect(synced).toHaveBeenCalledExactlyOnceWith({ count: 1, duplicates: [] });
    expect(stored()).toEqual([]);
  });

  it('runs the check first and saves nothing when it refuses', async () => {
    const tab = await openTab();
    const check = vi.fn(() => {
      throw new Error('Locked');
    });
    await online(false);
    await expect(tab.saveOp(createOp('a'), check)).rejects.toThrow('Locked');
    expect(stored()).toEqual([]);
    await online(true);
    await tab.saveOp(createOp('b'), check);
    expect(check).toHaveBeenCalledOnce();
  });

  it('an entry edited, then deleted, before it was ever sent sends nothing', async () => {
    const tab = await openTab();
    await online(false);
    const a = createOp('a');
    await tab.saveOp(a);
    await tab.saveOp(updateOp(a.row!, { ...entry('a'), amount: 500_00 }));
    expect(stored()).toMatchObject([{ kind: 'create', row: { amount: 500_00 } }]);
    expect(await tab.saveOp(deleteOp(stored()[0]!.row!))).toEqual({ id: 'a', queued: false });
    await online(true);
    expect(world.writes).toEqual([]);
    expect(stored()).toEqual([]);
  });

  it('says which sent entry another transaction may already record', async () => {
    world.rows.set('mac', { ...row(entry('mac')) });
    const tab = await openTab();
    await online(false);
    await tab.saveOp(createOp('a'));
    await tab.saveOp(createOp('b', { amount: 99_00 }));
    const synced = vi.fn();
    tab.onOutboxSynced(synced);
    await online(true);
    expect(synced).toHaveBeenCalledExactlyOnceWith({ count: 2, duplicates: ['a'] });
  });
});

describe('the runner', () => {
  const waiting = async (...ids: string[]) => {
    const tab = await openTab();
    await online(false);
    for (const id of ids) await tab.saveOp(createOp(id));
    return tab;
  };

  it('a 5xx or a refusal of one entry does not hold up the others', async () => {
    const tab = await waiting('a', 'b', 'c');
    world.answers.push({ status: 500 }, { status: 409, code: 'CONFLICT', message: 'Locked' });
    await online(true);
    expect(world.writes).toEqual(['POST a', 'POST b', 'POST c']);
    expect(saved()).toEqual(['c']);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(saved()).toEqual(['c', 'a']);
    // The refused one stays, with its reason, until the owner decides.
    await vi.advanceTimersByTimeAsync(600_000);
    expect(stored()).toMatchObject([
      { entityId: 'b', state: 'rejected', error: { code: 'CONFLICT', message: 'Locked' } },
    ]);
    await tab.retryEntry(stored()[0]!.opId);
    expect(saved()).toEqual(['c', 'a', 'b']);
  });

  it('stops at the first missing answer and tries again later', async () => {
    await waiting('a', 'b');
    world.answers.push('down');
    await online(true);
    expect(world.writes).toEqual(['POST a']);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(saved().sort()).toEqual(['a', 'b']);
  });

  it('a 401 ends the run', async () => {
    await waiting('a', 'b');
    world.answers.push({ status: 401 });
    await online(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(world.writes).toEqual(['POST a']);
    expect(states()).toEqual(['create a waiting 0', 'create b waiting 0']);
  });

  it('a refused entry can be corrected; a second refusal keeps it', async () => {
    const tab = await waiting('a');
    world.answers.push({ status: 409, code: 'CONFLICT', message: 'Locked' });
    await online(true);
    const { row: shown } = stored()[0]!;
    world.answers.push({ status: 409, code: 'CONFLICT', message: 'Still locked' });
    const edit = (note: string) => tab.saveOp(updateOp(shown!, { ...entry('a'), note }));
    await expect(edit('one')).rejects.toThrow('Still locked');
    expect(stored()).toMatchObject([
      { kind: 'create', state: 'rejected', error: { message: 'Still locked' } },
    ]);
    expect(await edit('two')).toEqual({ id: 'a', queued: false });
    expect(world.rows.get('a')).toMatchObject({ note: 'two' });
  });

  it('an edit while the outcome is unknown is sent after the entry', async () => {
    const tab = await openTab();
    world.answers.push('lost');
    const a = createOp('a');
    await tab.saveOp(a);
    expect(await tab.saveOp(updateOp(a.row!, { ...entry('a'), note: 'later' }))).toMatchObject({
      queued: true,
    });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(world.writes).toEqual(['POST a', 'POST a', 'PATCH a']);
    expect(world.rows.get('a')).toMatchObject({ note: 'later' });
  });

  it('discarding an entry the server may have deletes it there', async () => {
    const tab = await openTab();
    world.answers.push('lost');
    await tab.saveOp(createOp('a'));
    await tab.discardEntry(stored()[0]!.opId);
    expect(world.writes).toEqual(['POST a', 'POST a', 'DELETE a']);
    expect(saved()).toEqual([]);
  });

  it('an edit of a transaction deleted elsewhere can be added as new', async () => {
    const tab = await openTab();
    await online(false);
    await tab.saveOp(updateOp(row(entry('gone')), { ...entry('gone'), note: 'mine' }));
    await online(true);
    expect(stored()).toMatchObject([{ state: 'rejected', error: { code: 'NOT_FOUND' } }]);
    await tab.addAsNew(stored()[0]!.opId);
    const [id] = saved();
    expect(id).not.toBe('gone');
    expect(world.rows.get(String(id))).toMatchObject({ note: 'mine', amount: 420_00 });
  });

  it('two tabs send each entry once', async () => {
    const first = await openTab();
    await openTab();
    await online(false);
    await first.saveOp(createOp('a'));
    await first.saveOp(createOp('b'));
    await online(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(world.writes).toEqual(['POST a', 'POST b']);
    expect(stored()).toEqual([]);
  });

  it('leaves a request of a killed app alone for 30 s, then sends it', async () => {
    const tab = await openTab();
    world.answers.push(() => new Promise(() => {}));
    void tab.saveOp(createOp('a'));
    await vi.advanceTimersByTimeAsync(10);
    events = new EventTarget();
    vi.stubGlobal('window', events);
    await openTab();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(world.writes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(11_000);
    expect(saved()).toEqual(['a']);
  });

  it('keeps what another version of the app stored', async () => {
    const later = { v: 2, opId: 'x', kind: 'split', entityId: 'x', createdAt: '2026-12-10' };
    world.disk = [later];
    const tab = await openTab();
    await tab.saveOp(createOp('a'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(world.writes).toEqual(['POST a']);
    expect(stored()).toMatchObject([{ state: 'rejected', body: later }]);
  });
});

describe('Confirm and Ignore', () => {
  it('online: sent at once; an ignore refetches the Inbox only', async () => {
    const tab = await openTab();
    await vi.advanceTimersByTimeAsync(5_000);
    world.reads = [];
    expect(await tab.saveOp(ignoreOp('m1', 'm2'))).toEqual({ id: 'm1', queued: false });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(world.reads).toEqual(['/inbox']);
    expect(stored()).toEqual([]);
    expect(await tab.saveOp(confirmOp('a', 'm3'))).toEqual({ id: 'a', queued: false });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(world.reads.filter((path) => path === '/inbox')).toHaveLength(2);
    expect(saved()).toEqual(['a']);
    expect(stored()).toEqual([]);
  });

  it('offline: they wait, and are sent once when the connection is back', async () => {
    const tab = await openTab();
    await online(false);
    expect(await tab.saveOp(confirmOp('a', 'm1'))).toEqual({ id: 'a', queued: true });
    expect(await tab.saveOp(ignoreOp('m2'))).toEqual({ id: 'm2', queued: true });
    const synced = vi.fn();
    tab.onOutboxSynced(synced);
    await online(true);
    expect(world.writes).toEqual(['POST a', 'POST m2']);
    expect(synced).toHaveBeenCalledExactlyOnceWith({ count: 2, duplicates: [] });
    expect([...world.decided]).toEqual(['m1', 'm2']);
    expect(stored()).toEqual([]);
  });

  it('Undo while it waits drops it here; nothing is sent', async () => {
    const tab = await openTab();
    await online(false);
    await tab.saveOp(confirmOp('a', 'm1'));
    await tab.saveOp(ignoreOp('m2'));
    expect(await tab.withdrawEntry('a')).toBe(true);
    expect(await tab.withdrawEntry('m2')).toBe(true);
    expect(stored()).toEqual([]);
    await online(true);
    expect(world.writes).toEqual([]);
  });

  it('Undo once it was sent is for the server', async () => {
    const tab = await openTab();
    await online(false);
    await tab.saveOp(confirmOp('a', 'm1'));
    await online(true);
    expect(await tab.withdrawEntry('a')).toBe(false);
  });

  it('Undo after a lost answer: sent again first, to know; offline it stays', async () => {
    const tab = await openTab();
    world.answers.push('lost');
    expect(await tab.saveOp(confirmOp('a', 'm1'))).toMatchObject({ queued: true });
    await online(false);
    await expect(tab.withdrawEntry('a')).rejects.toThrow("You're offline");
    expect(states()).toEqual(['confirm a waiting 1']);
    vi.stubGlobal('navigator', { ...navigator, onLine: true });
    expect(await tab.withdrawEntry('a')).toBe(false);
    expect(world.writes).toEqual(['POST a', 'POST a']);
    expect(saved()).toEqual(['a']);
  });

  it('handled on another device: a waiting confirm is refused, a waiting ignore is done', async () => {
    const tab = await openTab();
    await online(false);
    await tab.saveOp(confirmOp('a', 'm1'));
    await tab.saveOp(ignoreOp('m2'));
    world.decided.add('m1').add('m2');
    world.reads = [];
    await online(true);
    expect(stored()).toMatchObject([
      { entityId: 'a', state: 'rejected', error: { code: 'CONFLICT', field: 'messageIds' } },
    ]);
    expect(world.reads).toContain('/inbox');
    expect(saved()).toEqual([]);
    await tab.discardEntry(stored()[0]!.opId);
    expect(stored()).toEqual([]);
    expect(world.writes).toEqual(['POST a', 'POST m2']);
  });

  it('online, a confirm of a message handled elsewhere is not kept, and the Inbox is refetched', async () => {
    const tab = await openTab();
    await vi.advanceTimersByTimeAsync(5_000);
    world.decided.add('m1');
    world.reads = [];
    await expect(tab.saveOp(confirmOp('a', 'm1'))).rejects.toThrow('Already handled');
    await vi.advanceTimersByTimeAsync(10);
    expect(stored()).toEqual([]);
    expect(world.reads).toContain('/inbox');
  });
});

describe('an Owed balance made here (SPEC §6.2)', () => {
  const RAVI = { id: 'ravi-here', name: 'Ravi', currency: 'INR' };
  const owedBy = (accountId: string) => ({ part: { accountId, amount: 200_00 } });
  /** Save as the forms do (data/transactions.ts `createEntry`). */
  async function add(tab: Awaited<ReturnType<typeof openTab>>, input: TransactionCreate) {
    const { newEntry } = await import('./transactions');
    const food = { id: 'food', kind: 'expense', archivedAt: null, deletedAt: null };
    tab.client.setQueryData(keys.categories, [food]);
    const { input: body, row, check } = newEntry(tab.client, input);
    return tab.saveOp(op({ kind: 'create', entityId: body.id!, body, row }), check);
  }
  const bodies = () => stored().map((o) => o.body as TransactionCreate);

  it('goes with each entry that uses it, so they arrive after the first is discarded', async () => {
    const tab = await openTab();
    await online(false);
    await add(tab, { ...entry('a'), ...owedBy(RAVI.id), newOwed: RAVI });
    await add(tab, { ...entry('b'), ...owedBy(RAVI.id) });
    expect(bodies().map((b) => b.newOwed)).toEqual([RAVI, RAVI]);
    const parts = bodies().map((b) => b.part!.id);
    expect(new Set(parts).size).toBe(2);
    expect(stored().map((o) => o.row!.part!.id)).toEqual(parts);
    await tab.discardEntry(stored()[0]!.opId);
    expect(bodies()).toMatchObject([{ id: 'b', newOwed: RAVI }]);
    await online(true);
    expect(world.writes).toEqual(['POST b']);
    expect(stored()).toEqual([]);
  });

  it('what still waits follows the balance the server had under that name', async () => {
    const tab = await openTab();
    await online(false);
    await add(tab, { ...entry('a'), ...owedBy(RAVI.id), newOwed: RAVI });
    await add(tab, { ...entry('b'), ...owedBy(RAVI.id) });
    world.owed = [{ ...ACCOUNT, id: 'ravi-there', name: 'ravi', type: 'lent', openingBalance: 0 }];
    world.answers = ['ok', { status: 409, code: 'CONFLICT', message: 'Locked' }];
    await online(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(stored()).toMatchObject([
      {
        entityId: 'b',
        state: 'rejected',
        body: { part: { accountId: 'ravi-there' } },
        row: { part: { accountId: 'ravi-there' } },
      },
    ]);
  });

  it('"Add as new" gives the linked entry a new id too', async () => {
    const tab = await openTab();
    await online(false);
    const before = { ...row({ ...entry('gone'), part: { id: 'part', ...owedBy('x').part } }) };
    await tab.saveOp(updateOp(before, { ...entry('gone'), note: 'mine' }));
    await online(true);
    await tab.addAsNew(stored()[0]!.opId);
    const again = world.rows.get(String(saved()[0]))!;
    expect(again).toMatchObject({ note: 'mine', part: { accountId: 'x', amount: 200_00 } });
    expect((again.part as { id: string }).id).not.toBe('part');
  });
});

describe('the offline copy', () => {
  it('is fetched 3 s after the start, once per change, and not while fresh', async () => {
    const tab = await openTab();
    const windows = () => world.reads.filter((path) => path === '/transactions').length;
    expect(windows()).toBe(0);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(windows()).toBe(1);
    await tab.saveOp(createOp('a'));
    await tab.saveOp(createOp('b'));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(windows()).toBe(2);
    // Back to the app, with nothing changed.
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(windows()).toBe(2);
    expect(stored()).toEqual([]);
  });
});
