import { describe, expect, it } from 'vitest';
import { api, categoryId, createAccount, createTxn } from './helpers';

describe('accounts', () => {
  it('creates, lists, edits, closes and reopens an account', async () => {
    const a = await createAccount({
      name: 'HDFC Card',
      type: 'credit_card',
      openingBalance: -5_000_00,
      last4: '1234',
    });
    expect(a).toMatchObject({
      name: 'HDFC Card',
      status: 'active',
      balance: -5_000_00,
      last4: '1234',
      currency: 'INR',
    });

    const edited = await api<{ name: string }>('PATCH', `/accounts/${a.id}`, {
      name: 'HDFC Regalia',
      institution: 'HDFC',
    });
    expect(edited.status).toBe(200);
    expect(edited.body.name).toBe('HDFC Regalia');

    const closed = await api<{ status: string; closedOn: string }>(
      'POST',
      `/accounts/${a.id}/close`,
      { closedOn: '2026-12-15' },
    );
    expect(closed.body).toMatchObject({ status: 'closed', closedOn: '2026-12-15' });

    const reopened = await api<{ status: string; closedOn: null }>(
      'POST',
      `/accounts/${a.id}/reopen`,
    );
    expect(reopened.body).toMatchObject({ status: 'active', closedOn: null });

    const list = await api<Array<{ id: string }>>('GET', '/accounts');
    expect(list.body.map((x) => x.id)).toContain(a.id);
  });

  it('has no delete endpoint', async () => {
    const a = await createAccount();
    const res = await api('DELETE', `/accounts/${a.id}`);
    expect(res.status).toBe(404);
  });

  it('validates input', async () => {
    const res = await api<{ error: { code: string; field: string; message: string } }>(
      'POST',
      '/accounts',
      {
        name: 'X',
        type: 'piggy_bank',
        currency: 'INR',
        openingDate: '2026-12-01',
      },
    );
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', field: 'type' });

    const missing = await api<{ error: { message: string } }>('POST', '/accounts', {
      name: 'X',
      type: 'bank',
      currency: 'INR',
    });
    expect(missing.body.error.message).toBe('Opening date is required');
  });

  it('returns 404 for an unknown account', async () => {
    const res = await api<{ error: { code: string } }>(
      'POST',
      '/accounts/0194f000-0000-7000-8000-00000000ffff/close',
    );
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('closing keeps transactions; closed accounts take no new ones', async () => {
    const a = await createAccount({ name: 'Mashreq', currency: 'AED', openingBalance: 2_000_00 });
    expect(
      (
        await createTxn({
          type: 'expense',
          accountId: a.id,
          amount: 50_00,
          categoryId: categoryId('Food'),
        })
      ).status,
    ).toBe(201);
    await api('POST', `/accounts/${a.id}/close`);

    const txns = await api<unknown[]>('GET', `/transactions?accountId=${a.id}`);
    expect(txns.body).toHaveLength(1);

    const blocked = await createTxn({
      type: 'expense',
      accountId: a.id,
      amount: 1,
      categoryId: categoryId('Food'),
    });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error?.message).toBe('Mashreq is closed. Reopen it to add transactions.');

    const accounts = await api<Array<{ id: string; balance: number }>>('GET', '/accounts');
    expect(accounts.body.find((x) => x.id === a.id)?.balance).toBe(1_950_00);
  });

  it("won't change the currency once there are transactions, or move the opening date past them", async () => {
    const a = await createAccount();
    await createTxn({
      type: 'expense',
      accountId: a.id,
      amount: 100,
      categoryId: categoryId('Food'),
    });
    const ccy = await api<{ error: { code: string } }>('PATCH', `/accounts/${a.id}`, {
      currency: 'AED',
    });
    expect(ccy.status).toBe(409);
    const date = await api<{ error: { field: string } }>('PATCH', `/accounts/${a.id}`, {
      openingDate: '2026-12-11',
    });
    expect(date.status).toBe(400);
    expect(date.body.error.field).toBe('openingDate');
  });
});
