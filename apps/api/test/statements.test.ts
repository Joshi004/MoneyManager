import type {
  StatementImportResult,
  StatementLinesResponse,
  StatementsResponse,
  StatementUndoResult,
  Transaction,
} from '@mm/core';
import { newId } from '@mm/core';
import { env } from 'cloudflare:workers';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import type { AppEnv } from '../src/env';
import { DAY, api, categoryId, createAccount, createTxn } from './helpers';

// Synthetic data only.
type Err = { error?: { code: string; message: string; field?: string } };
type Imported = StatementImportResult & Err;
type Row = Record<string, unknown> & {
  fingerprint: string;
  transaction?: Record<string, unknown>;
};

const food = () => categoryId('Food');

beforeEach(async () => {
  for (const table of [
    'statement_lines',
    'statement_imports',
    'transactions',
    'account_snapshots',
    'month_closes',
    'accounts',
    'fx_rates',
  ]) {
    await env.DB.prepare(`DELETE FROM ${table}`).run();
  }
});

const head = (accountId: string, over: Record<string, unknown> = {}) => ({
  id: newId(),
  accountId,
  parser: 'hdfc-bank',
  parserVersion: 1,
  fileHash: 'a'.repeat(64),
  from: '2026-11-20',
  to: '2026-12-22',
  opening: 100_000_00,
  closing: 90_000_00,
  rowCount: 40,
  ...over,
});

let serial = 0;
const lineOf = (amount: number, date = DAY) => ({
  fingerprint: `${date}|${amount}|row ${++serial}|1`,
  date,
  amount,
  balance: 50_000_00,
  description: `UPI-SAMPLE SHOP ${serial}`,
  refNo: `REF0000${serial}`,
});

/** A row to add: an expense of `amount` on the account, unless `over` says otherwise. */
function addRow(accountId: string, amount: number, over: Record<string, unknown> = {}): Row {
  const line = lineOf(-amount, (over.date as string | undefined) ?? DAY);
  return {
    ...line,
    action: 'add',
    transaction: {
      id: newId(),
      date: line.date,
      type: 'expense',
      accountId,
      amount,
      categoryId: food(),
      merchant: `Shop ${serial}`,
      note: line.description,
      refNo: line.refNo,
      ...over,
    },
  };
}
const matchRow = (transactionId: string, amount: number, date = DAY): Row => ({
  ...lineOf(amount, date),
  action: 'match',
  transactionId,
});

const send = (statement: ReturnType<typeof head>, rows: Row[]) =>
  api<Imported>('POST', '/statements/import', { import: statement, rows });
const undo = (id: string) => api<StatementUndoResult & Err>('POST', `/statements/${id}/undo`);
const list = async () => (await api<Transaction[]>('GET', '/transactions')).body;
const linesOf = async (accountId: string, from = '2026-12-01', to = '2026-12-31') =>
  (
    await api<StatementLinesResponse>(
      'GET',
      `/statements/lines?accountId=${accountId}&from=${from}&to=${to}`,
    )
  ).body.lines;
const count = async (table: string) =>
  (await env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const counts = async () => [
  await count('transactions'),
  await count('statement_lines'),
  await count('statement_imports'),
];
/** Every stored transaction, to show that nothing changed. */
const stored = async () =>
  (await env.DB.prepare('SELECT * FROM transactions ORDER BY id').all()).results;

const close = (month: string, kind: 'full' | 'snapshot_only', status: 'open' | 'locked') =>
  env.DB.prepare(
    `INSERT INTO month_closes (id, month, status, kind, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'x', 'x')`,
  )
    .bind(newId(), month, status, kind)
    .run();

/** The test database, counting its queries as D1 does: a batch is one. */
function countingDb() {
  const seen = { queries: 0, statements: 0 };
  const inner = new WeakMap<object, D1PreparedStatement>();
  const wrap = (s: D1PreparedStatement): D1PreparedStatement => {
    const run =
      (method: 'all' | 'raw' | 'run' | 'first') =>
      (...args: unknown[]) => {
        seen.queries += 1;
        return (s[method] as (...a: unknown[]) => unknown)(...args);
      };
    const wrapped = {
      bind: (...values: unknown[]) => wrap(s.bind(...values)),
      all: run('all'),
      raw: run('raw'),
      run: run('run'),
      first: run('first'),
    } as unknown as D1PreparedStatement;
    inner.set(wrapped, s);
    return wrapped;
  };
  const DB = {
    prepare: (query: string) => wrap(env.DB.prepare(query)),
    batch: (statements: D1PreparedStatement[]) => {
      seen.queries += 1;
      seen.statements += statements.length;
      return env.DB.batch(statements.map((s) => inner.get(s) ?? s));
    },
  } as unknown as D1Database;
  return { DB, seen };
}

describe('POST /api/statements/import', () => {
  it('adds 25 rows and stores their lines and the import', async () => {
    const hdfc = await createAccount();
    const statement = head(hdfc.id);
    const rows = Array.from({ length: 25 }, (_, i) => addRow(hdfc.id, (i + 1) * 100));
    const res = await send(statement, rows);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      added: rows.map((r) => ({
        fingerprint: r.fingerprint,
        transactionId: r.transaction!.id,
      })),
      matched: 0,
    });
    const saved = await list();
    expect(saved).toHaveLength(25);
    const first = saved.find((t) => t.id === rows[0]!.transaction!.id);
    expect(first).toMatchObject({
      source: 'statement',
      status: 'confirmed',
      amount: 100,
      baseAmount: 100,
      note: rows[0]!.description,
      refNo: rows[0]!.refNo,
      isAdjustment: false,
    });
    const line = await env.DB.prepare('SELECT * FROM statement_lines WHERE fingerprint = ?')
      .bind(rows[0]!.fingerprint)
      .first();
    expect(line).toMatchObject({
      import_id: statement.id,
      account_id: hdfc.id,
      date: DAY,
      amount: -100,
      balance: 50_000_00,
      description: rows[0]!.description,
      status: 'added',
      transaction_id: rows[0]!.transaction!.id,
      deleted_at: null,
    });
  });

  it('refuses more than 25 rows', async () => {
    const hdfc = await createAccount();
    const rows = Array.from({ length: 26 }, () => addRow(hdfc.id, 100));
    const res = await send(head(hdfc.id), rows);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', field: 'rows' });
  });

  it('stays under 15 queries for 25 rows, also when exchange rates must be fetched', async () => {
    const hdfc = await createAccount();
    const neo = await createAccount({ name: 'Mashreq Neo', currency: 'AED' });
    const run = async (accountId: string) => {
      const { DB, seen } = countingDb();
      const rows = Array.from({ length: 25 }, () => addRow(accountId, 100));
      const res = await app.request(
        '/api/statements/import',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ import: head(accountId), rows }),
        },
        { ...env, DB },
      );
      expect(res.status).toBe(201);
      return seen;
    };
    const inr = await run(hdfc.id);
    await env.DB.prepare('DELETE FROM fx_rates').run();
    const aed = await run(neo.id);
    console.log(
      `25 rows: ${inr.queries} queries (INR), ${aed.queries} (AED, rates fetched), ` +
        `${inr.statements} statements in the batch`,
    );
    expect(inr.queries).toBeGreaterThan(0);
    expect(inr.queries).toBeLessThan(15);
    expect(aed.queries).toBeLessThan(15);
    expect(inr.statements).toBe(51);
  });

  it('adds nothing twice when the same request is sent again', async () => {
    const hdfc = await createAccount();
    const bus = await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 70_00,
      categoryId: food(),
    });
    const statement = head(hdfc.id);
    const rows = [addRow(hdfc.id, 100_00), addRow(hdfc.id, 200_00), matchRow(bus.body.id, -70_00)];
    const first = await send(statement, rows);
    expect(first.status).toBe(201);
    const before = [await counts(), await stored()];
    const again = await send(statement, rows);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect([await counts(), await stored()]).toEqual(before);

    // Even when the owner edited one and the month was locked in between.
    await api('PATCH', `/transactions/${rows[0]!.transaction!.id as string}`, { note: 'Mine' });
    await close('2026-12', 'full', 'locked');
    const edited = await stored();
    expect((await send(statement, rows)).status).toBe(200);
    expect(await stored()).toEqual(edited);
  });

  it('writes only the missing rows when some were stored before, under one import', async () => {
    const hdfc = await createAccount();
    const statement = head(hdfc.id);
    const one = addRow(hdfc.id, 100_00);
    const two = addRow(hdfc.id, 200_00);
    await send(statement, [one]);
    const res = await send(statement, [one, two]);
    expect(res.status).toBe(201);
    expect(res.body.added.map((a) => a.transactionId)).toEqual([
      one.transaction!.id,
      two.transaction!.id,
    ]);
    expect(await counts()).toEqual([2, 2, 1]);
  });

  it('records two identical requests at the same moment once', async () => {
    const hdfc = await createAccount();
    const statement = head(hdfc.id);
    const rows = [addRow(hdfc.id, 100_00), addRow(hdfc.id, 200_00)];
    const answers = await Promise.all([send(statement, rows), send(statement, rows)]);
    for (const a of answers) {
      expect([200, 201]).toContain(a.status);
      expect(a.body.added).toHaveLength(2);
    }
    expect(await counts()).toEqual([2, 2, 1]);
  });

  it('records a row once when two imports send it at the same moment', async () => {
    const hdfc = await createAccount();
    const row = addRow(hdfc.id, 100_00);
    const other = { ...row, transaction: { ...row.transaction, id: newId() } };
    const answers = await Promise.all([send(head(hdfc.id), [row]), send(head(hdfc.id), [other])]);
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409]);
    expect(await counts()).toEqual([1, 1, 1]);
  });

  it('refuses a row another import has already added', async () => {
    const hdfc = await createAccount();
    const row = addRow(hdfc.id, 100_00);
    await send(head(hdfc.id), [row]);
    const before = await counts();
    // The same transaction id under another import, and a new one: neither is attached.
    for (const id of [row.transaction!.id, newId()]) {
      const res = await send(head(hdfc.id), [
        addRow(hdfc.id, 5_00),
        { ...row, transaction: { ...row.transaction, id } },
      ]);
      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({ code: 'CONFLICT', field: 'rows.1' });
    }
    expect(await counts()).toEqual(before);
  });

  it("never overwrites or attaches a transaction id that's already used", async () => {
    const hdfc = await createAccount();
    const mine = await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 100_00,
      categoryId: food(),
      merchant: 'Mine',
    });
    const before = await stored();
    // Even with the same amount, and also once it is deleted.
    const add = await send(head(hdfc.id), [addRow(hdfc.id, 100_00, { id: mine.body.id })]);
    expect(add.status).toBe(409);
    expect(add.body.error).toMatchObject({ code: 'CONFLICT', field: 'rows.0.transaction.id' });
    expect(await stored()).toEqual(before);
    expect(await count('statement_lines')).toBe(0);
    await api('DELETE', `/transactions/${mine.body.id}`);
    const gone = await send(head(hdfc.id), [addRow(hdfc.id, 100_00, { id: mine.body.id })]);
    expect(gone.status).toBe(409);
    expect(await list()).toHaveLength(0);
  });

  it('refuses an import id used for another statement', async () => {
    const hdfc = await createAccount();
    const sbi = await createAccount({ name: 'SBI' });
    const statement = head(hdfc.id);
    await send(statement, [addRow(hdfc.id, 1_00)]);
    const res = await send({ ...statement, accountId: sbi.id }, [addRow(sbi.id, 2_00)]);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'CONFLICT', field: 'import.id' });
    expect(await counts()).toEqual([1, 1, 1]);
  });

  it("refuses a transaction that doesn't change the account by the bank's amount", async () => {
    const hdfc = await createAccount();
    const sbi = await createAccount({ name: 'SBI' });
    const good = addRow(hdfc.id, 5_00);
    for (const wrong of [
      { amount: 99_00 },
      { type: 'income', categoryId: categoryId('Salary') },
      { accountId: sbi.id },
      // The other way round: the money would come into this account.
      { type: 'transfer', accountId: sbi.id, counterAccountId: hdfc.id },
    ]) {
      // The bank's amount stays −₹100, whatever the transaction says.
      const row = { ...addRow(hdfc.id, 100_00, wrong), amount: -100_00 };
      const res = await send(head(hdfc.id), [good, row]);
      expect(res.status, JSON.stringify(wrong)).toBe(400);
      expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', field: 'rows.1.amount' });
    }
    expect(await counts()).toEqual([0, 0, 0]);
  });

  it('ignores a source, status or label the client sends', async () => {
    const hdfc = await createAccount();
    const row = addRow(hdfc.id, 5_00, { source: 'manual', status: 'pending', labelIds: ['x'] });
    expect((await send(head(hdfc.id), [row])).status).toBe(201);
    expect((await list())[0]).toMatchObject({ source: 'statement', status: 'confirmed' });
    const trade = addRow(hdfc.id, 5_00, { type: 'investment' });
    expect((await send(head(hdfc.id), [trade])).status).toBe(400);
  });

  it('writes nothing when one row breaks a rule, and names the row', async () => {
    const hdfc = await createAccount();
    const bad = addRow(hdfc.id, 7_00, { categoryId: null, merchant: 'Corner Shop' });
    const res = await send(head(hdfc.id), [addRow(hdfc.id, 5_00), bad]);
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Corner Shop: Choose a category',
      field: 'rows.1.transaction.categoryId',
    });
    expect(await counts()).toEqual([0, 0, 0]);
  });

  it('refuses locked months and imported ones, locked or not', async () => {
    const hdfc = await createAccount({ openingDate: '2026-01-01' });
    const old = await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 9_00,
      categoryId: food(),
      date: '2026-10-05',
    });
    await close('2026-09', 'snapshot_only', 'open');
    await close('2026-10', 'snapshot_only', 'locked');
    await close('2026-11', 'full', 'locked');
    const ok = addRow(hdfc.id, 1_00);
    const cases: [Row, string, string][] = [
      [addRow(hdfc.id, 5_00, { date: '2026-09-05' }), 'imported from the sheet', 'rows.1.date'],
      [addRow(hdfc.id, 5_00, { date: '2026-10-05' }), 'imported from the sheet', 'rows.1.date'],
      [addRow(hdfc.id, 5_00, { date: '2026-11-05' }), 'November 2026 is locked', 'rows.1.date'],
      // Booked in an open month, but recorded in a closed one.
      [
        withDate(addRow(hdfc.id, 5_00), '2026-09-30'),
        'imported from the sheet',
        'rows.1.transaction.date',
      ],
      [matchRow(old.body.id, -9_00, '2026-10-05'), 'imported from the sheet', 'rows.1.date'],
    ];
    for (const [row, message, field] of cases) {
      const res = await send(head(hdfc.id), [ok, row]);
      expect(res.status, field).toBe(409);
      expect(res.body.error).toMatchObject({ code: 'CONFLICT', field });
      expect(res.body.error!.message).toContain(message);
    }
    expect(await counts()).toEqual([1, 0, 0]);

    function withDate(row: Row, date: string): Row {
      return { ...row, transaction: { ...row.transaction, date } };
    }
  });

  it('stores the base amounts of a foreign account', async () => {
    const neo = await createAccount({ name: 'Mashreq Neo', currency: 'AED' });
    const res = await send(head(neo.id, { parser: 'mashreq' }), [addRow(neo.id, 100_00)]);
    expect(res.status).toBe(201);
    // 85.5 / 3.6725 INR for 1 AED.
    expect((await list())[0]).toMatchObject({
      currency: 'AED',
      amount: 100_00,
      baseRate: 232_811_436_351,
      baseAmount: 2_328_11,
    });
  });

  it('adds a transfer seen from either side, also between currencies', async () => {
    const hdfc = await createAccount();
    const neo = await createAccount({ name: 'Mashreq Neo', currency: 'AED' });
    const transfer = {
      type: 'transfer',
      accountId: neo.id,
      counterAccountId: hdfc.id,
      counterAmount: 2_300_00,
      categoryId: null,
    };
    // HDFC's statement shows the rupees received.
    const row = { ...addRow(neo.id, 100_00, transfer), amount: 2_300_00 };
    expect((await send(head(hdfc.id), [row])).status).toBe(201);
    // Mashreq's shows the same transfer going out: it is matched, not added.
    const id = row.transaction!.id as string;
    const res = await send(head(neo.id, { parser: 'mashreq' }), [matchRow(id, -100_00)]);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ added: [], matched: 1 });
    expect(await list()).toHaveLength(1);
  });

  it('refuses an unknown account', async () => {
    const res = await send(head(newId()), [addRow(newId(), 1_00)]);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ field: 'import.accountId' });
  });
});

describe('match', () => {
  it('links a transaction without changing it', async () => {
    const hdfc = await createAccount();
    const t = await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 70_00,
      categoryId: food(),
    });
    const before = await stored();
    const res = await send(head(hdfc.id), [matchRow(t.body.id, -70_00)]);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ added: [], matched: 1 });
    expect(await stored()).toEqual(before);
    expect(await linesOf(hdfc.id)).toEqual([
      { fingerprint: expect.any(String), status: 'matched', transactionId: t.body.id, live: true },
    ]);
  });

  it('links to a transaction in a locked month when the bank booked it later', async () => {
    const hdfc = await createAccount({ openingDate: '2026-11-01' });
    const t = await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 70_00,
      categoryId: food(),
      date: '2026-11-30',
    });
    await close('2026-11', 'full', 'locked');
    const res = await send(head(hdfc.id), [matchRow(t.body.id, -70_00, '2026-12-01')]);
    expect(res.status).toBe(201);
  });

  it("refuses one that's gone, pending, of another amount or already matched", async () => {
    const hdfc = await createAccount();
    const make = async (over: Record<string, unknown> = {}) =>
      (
        await createTxn({
          type: 'expense',
          accountId: hdfc.id,
          amount: 70_00,
          categoryId: food(),
          ...over,
        })
      ).body.id;
    const taken = await make();
    expect((await send(head(hdfc.id), [matchRow(taken, -70_00)])).status).toBe(201);
    const deleted = await make();
    await api('DELETE', `/transactions/${deleted}`);
    const cases: [string, number][] = [
      [newId(), 404],
      [deleted, 404],
      [await make({ status: 'pending' }), 409],
      [await make({ amount: 71_00 }), 409],
      [taken, 409],
    ];
    const before = await counts();
    for (const [id, status] of cases) {
      const res = await send(head(hdfc.id), [addRow(hdfc.id, 1_00), matchRow(id, -70_00)]);
      expect(res.status).toBe(status);
      expect(res.body.error!.field).toBe('rows.1.transactionId');
    }
    expect(await counts()).toEqual(before);
  });
});

describe('undo', () => {
  async function imported() {
    const hdfc = await createAccount();
    const mine = await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 70_00,
      categoryId: food(),
    });
    const statement = head(hdfc.id);
    const rows = [addRow(hdfc.id, 100_00), addRow(hdfc.id, 200_00)];
    await send(statement, [...rows, matchRow(mine.body.id, -70_00)]);
    return { hdfc, mine: mine.body.id, statement, rows };
  }

  it('deletes exactly what the import added and forgets its rows', async () => {
    const { hdfc, mine, statement, rows } = await imported();
    const other = addRow(hdfc.id, 300_00);
    await send(head(hdfc.id), [other]);
    const before = (await stored()).find((t) => t.id === mine);

    const res = await undo(statement.id);
    expect(res).toEqual({ status: 200, body: { undone: 2 } });
    expect((await list()).map((t) => t.id).sort()).toEqual(
      [mine, other.transaction!.id as string].sort(),
    );
    expect((await stored()).find((t) => t.id === mine)).toEqual(before);
    expect((await linesOf(hdfc.id)).map((l) => l.transactionId)).toEqual([other.transaction!.id]);
    // Soft delete only (R15).
    expect(await counts()).toEqual([4, 4, 2]);

    // Sent again, it answers the same and changes nothing.
    const after = await stored();
    expect(await undo(statement.id)).toEqual({ status: 200, body: { undone: 2 } });
    expect(await stored()).toEqual(after);

    // A late copy of the import doesn't bring the rows back.
    const late = await send(statement, rows);
    expect(late.status).toBe(409);
    expect(late.body.error).toMatchObject({ code: 'CONFLICT', field: 'import.id' });
    expect(await stored()).toEqual(after);
  });

  it('is refused, with nothing changed, when one was edited since', async () => {
    const { statement, rows } = await imported();
    const id = rows[1]!.transaction!.id as string;
    // Not in the same millisecond as the import: the edit is seen by its time.
    const start = Date.now();
    await vi.waitUntil(() => Date.now() > start, { interval: 1 });
    await api('PATCH', `/transactions/${id}`, { note: 'Shared with a friend' });
    const before = [await stored(), await count('statement_lines')];
    const res = await undo(statement.id);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'CONFLICT' });
    expect(res.body.error!.message).toBe(
      `${rows[1]!.transaction!.merchant as string} was changed after it was added: delete it from Transactions`,
    );
    expect([await stored(), await count('statement_lines')]).toEqual(before);
  });

  it('is refused when its month was locked since', async () => {
    const { statement } = await imported();
    await close('2026-12', 'full', 'locked');
    const before = await stored();
    const res = await undo(statement.id);
    expect(res.status).toBe(409);
    expect(res.body.error!.message).toBe(
      'December 2026 is locked. Unlock it to change its transactions.',
    );
    expect(await stored()).toEqual(before);
  });

  it('leaves out a transaction the owner already deleted', async () => {
    const { statement, rows } = await imported();
    await api('DELETE', `/transactions/${rows[0]!.transaction!.id as string}`);
    expect((await undo(statement.id)).body).toEqual({ undone: 1 });
  });

  it('answers 404 for an unknown import', async () => {
    expect((await undo(newId())).status).toBe(404);
  });

  it('lets the rows be added again, after an undo and after a delete', async () => {
    const { hdfc, statement, rows } = await imported();
    await undo(statement.id);
    const fresh = (row: Row): Row => ({ ...row, transaction: { ...row.transaction, id: newId() } });

    const second = head(hdfc.id);
    const again = rows.map(fresh);
    expect((await send(second, again)).status).toBe(201);
    expect(await count('statement_lines')).toBe(3);

    // Deleted from Transactions: the row is free, and its line moves to the new import.
    await api('DELETE', `/transactions/${again[0]!.transaction!.id as string}`);
    expect((await linesOf(hdfc.id)).map((l) => l.live).sort()).toEqual([false, true]);
    const third = head(hdfc.id);
    const last = fresh(rows[0]!);
    expect((await send(third, [last])).status).toBe(201);
    expect((await send(third, [last])).status).toBe(200);
    const { body } = await api<StatementsResponse>('GET', '/statements');
    expect(Object.fromEntries(body.imports.map((i) => [i.id, i.added]))).toEqual({
      [second.id]: 1,
      [third.id]: 1,
    });

    // Undoing the older import leaves the row the newer one added.
    expect((await undo(second.id)).body).toEqual({ undone: 1 });
    expect((await list()).map((t) => t.id)).toContain(last.transaction!.id);
  });

  it('records a freed row once when two imports take it at the same moment', async () => {
    const { hdfc, statement, rows } = await imported();
    await undo(statement.id);
    const fresh = () => ({ ...rows[0]!, transaction: { ...rows[0]!.transaction, id: newId() } });
    const before = (await list()).length;
    const answers = await Promise.all([
      send(head(hdfc.id), [fresh()]),
      send(head(hdfc.id), [fresh()]),
    ]);
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409]);
    expect(await list()).toHaveLength(before + 1);
  });
});

describe('GET /api/statements and /lines', () => {
  it('lists imports newest first with their counts, by account', async () => {
    const hdfc = await createAccount();
    const sbi = await createAccount({ name: 'SBI' });
    const one = head(hdfc.id);
    const two = head(sbi.id, { parser: 'sbi' });
    const row = addRow(hdfc.id, 1_00);
    await send(one, [row, addRow(hdfc.id, 2_00)]);
    await env.DB.prepare(
      "UPDATE statement_imports SET created_at = '2026-12-01T00:00:00.000Z'",
    ).run();
    await send(two, [addRow(sbi.id, 3_00)]);
    const all = (await api<StatementsResponse>('GET', '/statements')).body.imports;
    expect(all.map((i) => i.id)).toEqual([two.id, one.id]);
    const mine = (await api<StatementsResponse>('GET', `/statements?accountId=${hdfc.id}`)).body;
    expect(mine.imports).toEqual([
      {
        id: one.id,
        accountId: hdfc.id,
        parser: 'hdfc-bank',
        parserVersion: 1,
        from: '2026-11-20',
        to: '2026-12-22',
        opening: 100_000_00,
        closing: 90_000_00,
        rowCount: 40,
        added: 2,
        matched: 0,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ]);
    await undo(one.id);
    expect((await api<StatementsResponse>('GET', '/statements')).body.imports).toHaveLength(1);
  });

  it("gives the period's lines of one account, and which transactions still exist", async () => {
    const hdfc = await createAccount();
    const sbi = await createAccount({ name: 'SBI' });
    const early = addRow(hdfc.id, 1_00, { date: '2026-12-01' });
    const late = addRow(hdfc.id, 2_00, { date: '2026-12-20' });
    await send(head(hdfc.id), [late, early]);
    await send(head(sbi.id), [addRow(sbi.id, 3_00)]);
    await api('DELETE', `/transactions/${late.transaction!.id as string}`);
    expect(await linesOf(hdfc.id)).toEqual([
      {
        fingerprint: early.fingerprint,
        status: 'added',
        transactionId: early.transaction!.id,
        live: true,
      },
      {
        fingerprint: late.fingerprint,
        status: 'added',
        transactionId: late.transaction!.id,
        live: false,
      },
    ]);
    expect(await linesOf(hdfc.id, '2026-12-01', '2026-12-01')).toHaveLength(1);
    const bad = await api<Err>('GET', '/statements/lines?accountId=x&from=2026-12-01');
    expect(bad.status).toBe(400);
  });
});

describe('login', () => {
  const TEAM = 'statements-team.cloudflareaccess.com';
  const CLIENT = 'capture-client.access';
  const prodEnv: AppEnv['Bindings'] = {
    DB: env.DB,
    ENVIRONMENT: 'production',
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_AUD: 'test-aud',
    OWNER_EMAIL: 'owner@example.com',
    INBOX_CLIENT_ID: CLIENT,
  };

  it('lets the owner in and refuses no token and the capture token, on the real app', async () => {
    const pair = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ keys: [jwk] }));
    const sign = (claims: Record<string, string>) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer(`https://${TEAM}`)
        .setAudience(['test-aud'])
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(pair.privateKey);
    const owner = await sign({ email: 'owner@example.com' });
    const machine = await sign({ common_name: CLIENT });
    const call = async (method: string, path: string, jwt?: string, body?: unknown) =>
      (
        await app.request(
          `https://money-manager.example.workers.dev/api${path}`,
          {
            method,
            headers: {
              'content-type': 'application/json',
              ...(jwt ? { 'Cf-Access-Jwt-Assertion': jwt } : {}),
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
          },
          prodEnv,
        )
      ).status;

    const hdfc = await createAccount();
    const statement = head(hdfc.id);
    const post = { import: statement, rows: [addRow(hdfc.id, 1_00)] };
    const calls: [string, string, unknown?][] = [
      ['GET', '/statements'],
      ['GET', `/statements/lines?accountId=${hdfc.id}&from=2026-12-01&to=2026-12-31`],
      ['POST', '/statements/import', post],
      ['POST', `/statements/${statement.id}/undo`],
    ];
    // The machine token is a working one: it may add to the Inbox.
    expect(
      await call('POST', '/inbox', machine, { messages: [{ body: 'Synthetic: INR 1 spent' }] }),
    ).toBe(201);
    for (const [method, path, body] of calls) {
      expect(await call(method, path, undefined, body), `no token: ${path}`).toBe(401);
      expect(await call(method, path, machine, body), `machine: ${path}`).toBe(401);
    }
    expect(await counts()).toEqual([0, 0, 0]);
    for (const [method, path, body] of calls) {
      expect(await call(method, path, owner, body), `owner: ${path}`).toBeLessThan(300);
    }
  });
});
