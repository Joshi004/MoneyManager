import type { Label, Transaction } from '@mm/core';
import { addMonths, currentMonth } from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, categoryId, createAccount, createTxn } from './helpers';

// Synthetic data only.
type Err = { error?: { code: string; message: string; field?: string } };
const LAST = addMonths(currentMonth(), -1);

beforeEach(async () => {
  for (const table of [
    'transaction_labels',
    'labels',
    'transactions',
    'account_snapshots',
    'month_rates',
    'month_closes',
    'accounts',
  ]) {
    await env.DB.prepare(`DELETE FROM ${table}`).run();
  }
});

const createLabel = async (name: string) => {
  const res = await api<Label & Err>('POST', '/labels', { name });
  expect(res.status).toBe(201);
  return res.body;
};

async function spend(body: Record<string, unknown> = {}) {
  const account = await createAccount({ openingDate: `${LAST}-01` });
  const res = await createTxn({
    type: 'expense',
    accountId: account.id,
    amount: 450_00,
    categoryId: categoryId('Food'),
    date: `${LAST}-10`,
    ...body,
  });
  expect(res.status).toBe(201);
  return { account, txn: res.body as unknown as Transaction };
}

describe('labels', () => {
  it('creates labels, lists them by name and refuses a case-insensitive duplicate', async () => {
    await createLabel('Goa trip');
    await createLabel('birthday');
    const dup = await api<Err>('POST', '/labels', { name: '  goa TRIP ' });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toMatchObject({ code: 'CONFLICT', field: 'name' });
    const empty = await api<Err>('POST', '/labels', { name: ' ' });
    expect(empty.status).toBe(400);
    const list = (await api<Label[]>('GET', '/labels')).body;
    expect(list.map((l) => l.name)).toEqual(['birthday', 'Goa trip']);
  });

  it('attaches labels on create and update, and returns them with the transaction', async () => {
    const goa = await createLabel('Goa trip');
    const work = await createLabel('Work');
    const { txn } = await spend({ labelIds: [work.id, goa.id, goa.id] });
    expect(txn.labels).toEqual([
      { id: goa.id, name: 'Goa trip' },
      { id: work.id, name: 'Work' },
    ]);

    const patched = await api<Transaction>('PATCH', `/transactions/${txn.id}`, {
      labelIds: [work.id],
    });
    expect(patched.status).toBe(200);
    expect(patched.body.labels).toEqual([{ id: work.id, name: 'Work' }]);

    // Other edits leave the labels alone; attaching one again reuses its old link.
    await api('PATCH', `/transactions/${txn.id}`, { note: 'lunch' });
    await api('PATCH', `/transactions/${txn.id}`, { labelIds: [goa.id, work.id] });
    const got = (await api<Transaction>('GET', `/transactions/${txn.id}`)).body;
    expect(got.labels.map((l) => l.name)).toEqual(['Goa trip', 'Work']);
    const links = await env.DB.prepare('SELECT COUNT(*) AS n FROM transaction_labels').first();
    expect(links).toEqual({ n: 2 });
  });

  it('refuses an unknown label', async () => {
    const res = await spend().then(({ txn }) =>
      api<Err>('PUT', `/transactions/${txn.id}/labels`, {
        labelIds: ['0194f000-0000-7000-8000-00000000ffff'],
      }),
    );
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ message: 'Unknown label', field: 'labelIds' });
  });

  it('writes nothing when a new or edited transaction has an unknown label', async () => {
    const goa = await createLabel('Goa trip');
    const gone = '0194f000-0000-7000-8000-00000000ffff';
    const { account, txn } = await spend({ labelIds: [goa.id] });
    const created = await createTxn({
      type: 'expense',
      accountId: account.id,
      amount: 100_00,
      categoryId: categoryId('Food'),
      date: `${LAST}-11`,
      labelIds: [goa.id, gone],
    });
    expect(created.status).toBe(400);
    expect(created.body.error).toMatchObject({ message: 'Unknown label', field: 'labelIds' });
    const edited = await api<Err>('PATCH', `/transactions/${txn.id}`, {
      amount: 1_00,
      labelIds: [gone],
    });
    expect(edited.status).toBe(400);

    const all = (await api<Transaction[]>('GET', '/transactions')).body;
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ amount: 450_00, labels: [{ id: goa.id, name: 'Goa trip' }] });
    const links = await env.DB.prepare('SELECT COUNT(*) AS n FROM transaction_labels').first();
    expect(links).toEqual({ n: 1 });
  });

  it('writes the labels in the batch of the transaction: if they fail, neither is stored', async () => {
    const goa = await createLabel('Goa trip');
    const account = await createAccount({ openingDate: `${LAST}-01` });
    await env.DB.prepare(
      `CREATE TRIGGER fail_labels BEFORE INSERT ON transaction_labels
       BEGIN SELECT RAISE(ABORT, 'label write failed'); END`,
    ).run();
    try {
      const res = await createTxn({
        type: 'expense',
        accountId: account.id,
        amount: 100_00,
        categoryId: categoryId('Food'),
        date: `${LAST}-11`,
        labelIds: [goa.id],
      });
      expect(res.status).toBe(500);
    } finally {
      await env.DB.prepare('DROP TRIGGER fail_labels').run();
    }
    const stored = await env.DB.prepare('SELECT COUNT(*) AS n FROM transactions').first();
    expect(stored).toEqual({ n: 0 });
  });

  it('filters transactions by label', async () => {
    const goa = await createLabel('Goa trip');
    const { account, txn } = await spend({ labelIds: [goa.id] });
    await createTxn({
      type: 'expense',
      accountId: account.id,
      amount: 100_00,
      categoryId: categoryId('Food'),
      date: `${LAST}-11`,
    });
    const all = (await api<Transaction[]>('GET', '/transactions')).body;
    expect(all).toHaveLength(2);
    expect(all.find((t) => t.id !== txn.id)!.labels).toEqual([]);
    const tagged = (await api<Transaction[]>('GET', `/transactions?label=${goa.id}`)).body;
    expect(tagged.map((t) => t.id)).toEqual([txn.id]);
  });

  it('soft-deletes a label: it disappears from transactions and the filter', async () => {
    const goa = await createLabel('Goa trip');
    const { txn } = await spend({ labelIds: [goa.id] });
    expect((await api('DELETE', `/labels/${goa.id}`)).status).toBe(204);
    expect((await api('DELETE', `/labels/${goa.id}`)).status).toBe(404);
    expect((await api<Label[]>('GET', '/labels')).body).toEqual([]);
    expect((await api<Transaction>('GET', `/transactions/${txn.id}`)).body.labels).toEqual([]);
    const row = await env.DB.prepare('SELECT deleted_at FROM labels WHERE id = ?')
      .bind(goa.id)
      .first<{ deleted_at: string | null }>();
    expect(row?.deleted_at).not.toBeNull();
    // The name is free again.
    await createLabel('Goa trip');
  });

  it('changes labels in a locked month, while other edits stay blocked (SPEC v0.9)', async () => {
    const goa = await createLabel('Goa trip');
    const { account, txn } = await spend();
    await api('PUT', `/months/${LAST}/snapshots`, {
      balances: [{ accountId: account.id, balance: 100_000_00 - 450_00 }],
    });
    expect((await api('POST', `/months/${LAST}/lock`, {})).status).toBe(200);

    const blocked = await api<Err>('PATCH', `/transactions/${txn.id}`, { labelIds: [goa.id] });
    expect(blocked.status).toBe(409);

    const res = await api<Transaction>('PUT', `/transactions/${txn.id}/labels`, {
      labelIds: [goa.id],
    });
    expect(res.status).toBe(200);
    expect(res.body.labels).toEqual([{ id: goa.id, name: 'Goa trip' }]);
    expect(res.body.amount).toBe(450_00);
  });
});
