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

describe('cards and names on accounts (SPEC v0.24)', () => {
  type Err = { error: { code: string; field?: string; message: string } };
  type WithCards = {
    id: string;
    cards: Array<{ last4: string; name: string | null }>;
    holderNames: string[];
  };

  it('stores debit cards and names, lists them, and replaces them on PATCH', async () => {
    const a = await createAccount({
      name: 'Mashreq Current',
      institution: 'Mashreq',
      currency: 'AED',
      last4: '0301',
      cards: [{ last4: '3164', name: 'NEO BIZ' }, { last4: '2136' }],
      holderNames: [' A Owner '],
    });
    expect(a).toMatchObject({
      cards: [
        { last4: '3164', name: 'NEO BIZ' },
        { last4: '2136', name: null },
      ],
      holderNames: ['A Owner'],
    });

    const list = await api<WithCards[]>('GET', '/accounts');
    expect(list.body.find((x) => x.id === a.id)).toMatchObject({
      cards: [{ last4: '3164' }, { last4: '2136' }],
      holderNames: ['A Owner'],
    });

    // A PATCH without the lists leaves them; a given list replaces the stored one.
    const renamed = await api<WithCards>('PATCH', `/accounts/${a.id}`, { notes: 'x' });
    expect(renamed.body.cards).toHaveLength(2);
    const replaced = await api<WithCards>('PATCH', `/accounts/${a.id}`, {
      cards: [{ last4: '2136', name: null }],
      holderNames: [],
    });
    expect(replaced.status).toBe(200);
    expect(replaced.body).toMatchObject({ cards: [{ last4: '2136' }], holderNames: [] });
  });

  it('keeps a closed card on the account (SPEC v0.26)', async () => {
    const a = await createAccount({
      name: 'Mashreq Closed Card',
      institution: 'Mashreq Closed',
      currency: 'AED',
      cards: [{ last4: '3164', name: 'NEO BIZ' }],
    });
    const closed = await api<WithCards & { cards: Array<{ closed?: boolean }> }>(
      'PATCH',
      `/accounts/${a.id}`,
      { cards: [{ last4: '3164', name: 'NEO BIZ', closed: true }] },
    );
    expect(closed.status).toBe(200);
    expect(closed.body.cards).toEqual([{ last4: '3164', name: 'NEO BIZ', closed: true }]);
    // Its digits still belong to this account.
    const clash = await api<Err>('POST', '/accounts', {
      name: 'Other Mashreq',
      type: 'bank',
      institution: 'mashreq closed',
      currency: 'AED',
      openingDate: '2026-12-01',
      cards: [{ last4: '3164' }],
    });
    expect(clash.status).toBe(400);
    expect(clash.body.error).toMatchObject({
      field: 'cards',
      message: '·· 3164 is already on Mashreq Closed Card',
    });
  });

  it('existing accounts read empty lists', async () => {
    const a = await createAccount({ name: 'Plain' });
    expect(a).toMatchObject({ cards: [], holderNames: [] });
  });

  it('checks card digits, card types and repeats', async () => {
    const bad = await api<Err>('POST', '/accounts', {
      name: 'X',
      type: 'bank',
      currency: 'INR',
      openingDate: '2026-12-01',
      cards: [{ last4: '12a4' }],
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatchObject({
      field: 'cards.0.last4',
      message: 'Enter exactly 4 digits',
    });

    const wallet = await api<Err>('POST', '/accounts', {
      name: 'Paytm',
      type: 'wallet',
      currency: 'INR',
      openingDate: '2026-12-01',
      cards: [{ last4: '1111' }],
    });
    expect(wallet.status).toBe(400);
    expect(wallet.body.error).toMatchObject({
      field: 'cards',
      message: "A wallet can't have cards: remove them first",
    });

    const twice = await api<Err>('POST', '/accounts', {
      name: 'Twice',
      type: 'bank',
      currency: 'INR',
      openingDate: '2026-12-01',
      last4: '5555',
      cards: [{ last4: '5555' }],
    });
    expect(twice.status).toBe(400);
    expect(twice.body.error.message).toBe('·· 5555 is listed twice');

    // Changing the type away from bank while cards remain is refused.
    const bank = await createAccount({ name: 'Typed', cards: [{ last4: '7018' }] });
    const toWallet = await api<Err>('PATCH', `/accounts/${bank.id}`, { type: 'wallet' });
    expect(toWallet.status).toBe(400);
    expect(toWallet.body.error.field).toBe('cards');
  });

  it('refuses digits already on another active account of the same institution', async () => {
    await createAccount({
      name: 'PNB Savings',
      institution: 'PNB',
      last4: '1146',
      cards: [{ last4: '7018' }],
    });
    const clash = await api<Err>('POST', '/accounts', {
      name: 'PNB Other',
      type: 'bank',
      institution: ' pnb ',
      currency: 'INR',
      openingDate: '2026-12-01',
      cards: [{ last4: '7018' }],
    });
    expect(clash.status).toBe(400);
    expect(clash.body.error).toMatchObject({
      field: 'cards',
      message: '·· 7018 is already on PNB Savings',
    });

    const lastClash = await api<Err>('POST', '/accounts', {
      name: 'PNB Card',
      type: 'credit_card',
      institution: 'PNB',
      currency: 'INR',
      openingDate: '2026-12-01',
      last4: '1146',
    });
    expect(lastClash.body.error).toMatchObject({ field: 'last4' });

    // Another institution, or none, isn't compared.
    await createAccount({ name: 'SBI', institution: 'SBI', cards: [{ last4: '7018' }] });
    await createAccount({ name: 'No bank', cards: [{ last4: '7018' }] });
  });

  it('ignores closed accounts, and checks again on reopen', async () => {
    const old = await createAccount({ name: 'Axis Old', institution: 'Axis', last4: '5010' });
    await api('POST', `/accounts/${old.id}/close`, { closedOn: '2026-12-15' });
    await createAccount({
      name: 'Axis Flipkart',
      type: 'credit_card',
      institution: 'Axis',
      last4: '5010',
    });
    const reopen = await api<Err>('POST', `/accounts/${old.id}/reopen`);
    expect(reopen.status).toBe(400);
    expect(reopen.body.error.message).toBe('·· 5010 is already on Axis Flipkart');
  });
});
