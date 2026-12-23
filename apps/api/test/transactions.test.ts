import { newId } from '@mm/core';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { api, categoryId, createAccount, createTxn, MONTH } from './helpers';

interface Txn {
  id: string;
  type: string;
  amount: number;
  currency: string;
  categoryId: string | null;
  counterAccountId: string | null;
  counterAmount: number | null;
  merchant: string | null;
  status: string;
  source: string;
  deletedAt: string | null;
}

describe('transactions', () => {
  it('creates with defaults and the account currency', async () => {
    const a = await createAccount({ currency: 'AED' });
    const res = await createTxn({
      type: 'expense',
      accountId: a.id,
      amount: 50_00,
      categoryId: categoryId('Food'),
      merchant: ' Carrefour ',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      currency: 'AED',
      status: 'confirmed',
      source: 'manual',
      merchant: 'Carrefour',
      counterAccountId: null,
    });
  });

  it('stores transfers without a category and with counter_amount', async () => {
    const hdfc = await createAccount();
    const card = await createAccount({
      name: 'Card',
      type: 'credit_card',
      openingBalance: -5_450_00,
    });
    const res = await createTxn({
      type: 'transfer',
      accountId: hdfc.id,
      counterAccountId: card.id,
      amount: 5_450_00,
      categoryId: categoryId('Food'),
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      categoryId: null,
      counterAccountId: card.id,
      counterAmount: 5_450_00,
    });
  });

  describe('validation', () => {
    it.each([
      [{ amount: 0 }, 'amount'],
      [{ amount: 12.5 }, 'amount'],
      [{ amount: -5 }, 'amount'],
      [{ categoryId: null }, 'categoryId'],
      [{ date: '2026-02-30' }, 'date'],
      [{ date: '2026-11-30' }, 'date'], // before the opening date
      [{ type: 'income' }, 'categoryId'], // Food is an expense category
    ])('rejects %j (field %s)', async (over, field) => {
      const a = await createAccount();
      const res = await createTxn({
        type: 'expense',
        accountId: a.id,
        amount: 100,
        categoryId: categoryId('Food'),
        ...over,
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', field });
    });

    it('rejects a transfer to the same account, or across currencies without the amount received', async () => {
      const inr = await createAccount();
      const aed = await createAccount({ name: 'Mashreq', currency: 'AED' });
      const same = await createTxn({
        type: 'transfer',
        accountId: inr.id,
        counterAccountId: inr.id,
        amount: 1,
      });
      expect(same.body.error?.message).toBe('Choose two different accounts');
      const cross = await createTxn({
        type: 'transfer',
        accountId: inr.id,
        counterAccountId: aed.id,
        amount: 1,
      });
      expect(cross.status).toBe(400);
      expect(cross.body.error).toMatchObject({
        message: 'Enter the amount received in AED',
        field: 'counterAmount',
      });
      const missing = await createTxn({ type: 'transfer', accountId: inr.id, amount: 1 });
      expect(missing.body.error?.field).toBe('counterAccountId');
    });

    it('rejects an unknown account and invalid JSON', async () => {
      const res = await createTxn({
        type: 'expense',
        accountId: '0194f000-0000-7000-8000-00000000ffff',
        amount: 1,
        categoryId: categoryId('Food'),
      });
      expect(res.body.error?.field).toBe('accountId');
      const { app } = await import('../src/app');
      const { env } = await import('cloudflare:workers');
      const bad = await app.request(
        '/api/transactions',
        { method: 'POST', body: '{nope', headers: { 'content-type': 'application/json' } },
        env,
      );
      expect(bad.status).toBe(400);
      expect(await bad.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
    });
  });

  it('edits, keeps editing allowed on closed accounts, and soft-deletes', async () => {
    const a = await createAccount();
    const t = (
      await createTxn({
        type: 'expense',
        accountId: a.id,
        amount: 100,
        categoryId: categoryId('Food'),
      })
    ).body;

    const edited = await api<Txn>('PATCH', `/transactions/${t.id}`, {
      amount: 250,
      merchant: 'Swiggy',
      categoryId: categoryId('Food delivery'),
    });
    expect(edited.body).toMatchObject({ amount: 250, merchant: 'Swiggy' });

    await api('POST', `/accounts/${a.id}/close`);
    const stillEditable = await api<Txn>('PATCH', `/transactions/${t.id}`, { note: 'late edit' });
    expect(stillEditable.status).toBe(200);

    const changedToIncome = await api<{ error: { field: string } }>(
      'PATCH',
      `/transactions/${t.id}`,
      { type: 'income' },
    );
    expect(changedToIncome.body.error.field).toBe('categoryId');

    const del = await api('DELETE', `/transactions/${t.id}`);
    expect(del.status).toBe(204);
    expect((await api('GET', `/transactions/${t.id}`)).status).toBe(404);
    expect(
      (await api<Txn[]>('GET', `/transactions?month=${MONTH}&accountId=${a.id}`)).body,
    ).toHaveLength(0);
    expect((await api('DELETE', `/transactions/${t.id}`)).status).toBe(404);
  });

  it('switching a transfer to an expense clears the counter account', async () => {
    const a = await createAccount();
    const b = await createAccount({ name: 'Axis' });
    const t = (
      await createTxn({ type: 'transfer', accountId: a.id, counterAccountId: b.id, amount: 100 })
    ).body;
    const res = await api<Txn>('PATCH', `/transactions/${t.id}`, {
      type: 'expense',
      categoryId: categoryId('Rent'),
    });
    expect(res.body).toMatchObject({
      type: 'expense',
      counterAccountId: null,
      counterAmount: null,
      categoryId: categoryId('Rent'),
    });
  });

  it('filters by month, account (either side), category (with children), type and text', async () => {
    // Tests in a file share one database, so this test uses its own month.
    const M = '2025-06';
    const D = `${M}-15`;
    const hdfc = await createAccount({ openingDate: `${M}-01` });
    const card = await createAccount({
      name: 'Card',
      type: 'credit_card',
      openingBalance: 0,
      openingDate: `${M}-01`,
    });
    await createTxn({
      type: 'expense',
      accountId: card.id,
      amount: 450_00,
      categoryId: categoryId('Restaurants'),
      merchant: 'Truffles 100%',
      date: D,
    });
    await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 1_000_00,
      categoryId: categoryId('Rent'),
      note: 'June rent',
      date: D,
    });
    await createTxn({
      type: 'transfer',
      accountId: hdfc.id,
      counterAccountId: card.id,
      amount: 450_00,
      date: D,
    });
    await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 1,
      categoryId: categoryId('Rent'),
      date: '2025-07-02',
    });

    const get = async (qs: string) => (await api<Txn[]>('GET', `/transactions?${qs}`)).body;
    expect(await get(`month=${M}`)).toHaveLength(3);
    expect(await get(`month=${M}&accountId=${card.id}`)).toHaveLength(2);
    expect(await get(`month=${M}&categoryId=${categoryId('Food')}`)).toHaveLength(1);
    expect(await get(`month=${M}&type=transfer`)).toHaveLength(1);
    expect((await get('q=truffles')).map((t) => t.merchant)).toEqual(['Truffles 100%']);
    expect(await get('q=100%25')).toHaveLength(1);
    expect(await get('q=_')).toHaveLength(0);
    expect(await get(`month=${M}&type=transfer&accountId=${card.id}`)).toHaveLength(1);
    expect((await get('q=june rent')).length).toBe(1);
    expect(await get('limit=2')).toHaveLength(2);
    expect((await api('GET', '/transactions?month=2026-13')).status).toBe(400);
  });
});

/** Sent again with the same id (a lost answer, a second tab): SPEC v0.53. */
describe('an id is recorded once', () => {
  const storedRow = (id: string) =>
    env.DB.prepare('SELECT * FROM transactions WHERE id = ?').bind(id).all();

  async function sent(date = '2026-12-10') {
    const account = await createAccount({ openingDate: '2026-01-01' });
    const body = {
      id: newId(),
      type: 'expense',
      accountId: account.id,
      amount: 100_00,
      categoryId: categoryId('Food'),
      merchant: 'Cafe',
      date,
    };
    const first = await createTxn(body);
    expect(first.status).toBe(201);
    expect(first.body.id).toBe(body.id);
    return { body, first: first.body };
  }

  it('answers 201, then 200 with the stored row, and keeps one row', async () => {
    const { body, first } = await sent();
    const before = (await storedRow(body.id)).results;
    const again = await createTxn(body);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first);
    const after = (await storedRow(body.id)).results;
    expect(after).toHaveLength(1);
    expect(after).toEqual(before);
  });

  it('keeps a later edit, and checks no rule', async () => {
    const { body } = await sent();
    await api('PATCH', `/transactions/${body.id}`, { amount: 250_00, note: 'edited' });
    const again = await createTxn(body);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ amount: 250_00, note: 'edited' });
    // A body that would now break a rule still gets the stored row.
    const broken = await createTxn({ ...body, categoryId: null });
    expect(broken.status).toBe(200);
    expect(broken.body).toMatchObject({ amount: 250_00 });
  });

  it('does not bring back a deleted one', async () => {
    const { body } = await sent();
    expect((await api('DELETE', `/transactions/${body.id}`)).status).toBe(204);
    const again = await createTxn(body);
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(body.id);
    expect(again.body.deletedAt).not.toBeNull();
    expect((await api('GET', `/transactions/${body.id}`)).status).toBe(404);
    expect((await storedRow(body.id)).results).toHaveLength(1);
  });

  it('answers in a month locked since, where a new one is refused', async () => {
    const { body, first } = await sent('2026-09-10');
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO month_closes (id, month, status, kind, unlock_log_json, created_at, updated_at)
       VALUES (?, '2026-09', 'locked', 'full', '[]', ?, ?)`,
    )
      .bind(newId(), now, now)
      .run();
    const again = await createTxn(body);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first);
    expect((await createTxn({ ...body, id: newId() })).status).toBe(409);
  });
});
