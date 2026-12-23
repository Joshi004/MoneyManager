import { describe, expect, it } from 'vitest';
import type { SpendingResponse } from '@mm/core';
import { api, categoryId, createAccount, createTxn, MONTH } from './helpers';

type Balance = { id: string; balance: number };
type ReportMonths = { months: { month: string; income: number | null; spending: number }[] };

/**
 * The owner verification scenario (PLAN Phase 1 🧪 steps 2–8), through what the app reads since
 * U6: balances from `GET /api/accounts`, the month's base-currency figures from `GET /api/spending`
 * (Home) and `GET /api/reports` (Stats). `GET /api/summary` was removed in U16.
 */
describe('the owner verification scenario (PLAN Phase 1 🧪 steps 2–8)', () => {
  it('produces the expected balances and month totals', async () => {
    const hdfc = await createAccount({ name: 'HDFC', openingBalance: 100_000_00 });
    const card = await createAccount({
      name: 'HDFC Card',
      type: 'credit_card',
      openingBalance: -5_000_00,
    });
    const mashreq = await createAccount({
      name: 'Mashreq',
      currency: 'AED',
      openingBalance: 2_000_00,
    });
    const lent = await createAccount({ name: 'Lent', type: 'lent', openingBalance: 0 });

    const balances = async () =>
      Object.fromEntries(
        (await api<Balance[]>('GET', '/accounts')).body.map((a) => [a.id, a.balance]),
      );
    const spending = async () =>
      (await api<SpendingResponse>('GET', `/spending?month=${MONTH}`)).body;
    const month = async () =>
      (await api<ReportMonths>('GET', `/reports?from=${MONTH}&to=${MONTH}`)).body.months[0]!;

    await createTxn({
      type: 'expense',
      accountId: card.id,
      amount: 450_00,
      categoryId: categoryId('Food'),
    });
    let b = await balances();
    expect(b[card.id]).toBe(-5_450_00);
    let s = await spending();
    expect(s.total).toBe(450_00);
    expect(s.byCategory).toEqual([{ categoryId: categoryId('Food'), amount: 450_00 }]);

    await createTxn({
      type: 'income',
      accountId: hdfc.id,
      amount: 90_000_00,
      categoryId: categoryId('Salary'),
    });
    b = await balances();
    expect(b[hdfc.id]).toBe(190_000_00);

    // Pay card bill: the key check, spending is still ₹450.
    await createTxn({
      type: 'transfer',
      accountId: hdfc.id,
      counterAccountId: card.id,
      amount: 5_450_00,
    });
    b = await balances();
    expect(b[card.id]).toBe(0);
    expect(b[hdfc.id]).toBe(184_550_00);
    expect((await spending()).total).toBe(450_00);

    // Lend.
    await createTxn({
      type: 'transfer',
      accountId: hdfc.id,
      counterAccountId: lent.id,
      amount: 1_000_00,
    });
    b = await balances();
    expect(b[lent.id]).toBe(1_000_00);
    expect((await spending()).total).toBe(450_00);
    expect(await month()).toMatchObject({ income: 90_000_00, spending: 450_00 });

    // AED stays on its own account; the base-currency figures are unchanged by it here.
    await createTxn({
      type: 'expense',
      accountId: mashreq.id,
      amount: 50_00,
      categoryId: categoryId('Food'),
    });
    b = await balances();
    expect(b[mashreq.id]).toBe(1_950_00);

    // A refund reduces spending; a pending item doesn't count.
    const before = (await spending()).total;
    await createTxn({
      type: 'refund',
      accountId: card.id,
      amount: 50_00,
      categoryId: categoryId('Food'),
    });
    await createTxn({
      type: 'expense',
      accountId: card.id,
      amount: 99_00,
      categoryId: categoryId('Food'),
      status: 'pending',
    });
    s = await spending();
    expect(s.total).toBe(before - 50_00);
    expect((await month()).spending).toBe(s.total);
  });
});

describe('settings', () => {
  it('returns defaults and saves changes', async () => {
    expect((await api('GET', '/settings')).body).toEqual({
      baseCurrency: 'INR',
      digitGrouping: 'indian',
      lastBackupAt: null,
    });
    const res = await api('PATCH', '/settings', { digitGrouping: 'international' });
    expect(res.body).toEqual({
      baseCurrency: 'INR',
      digitGrouping: 'international',
      lastBackupAt: null,
    });
    expect((await api('PATCH', '/settings', { digitGrouping: 'roman' })).status).toBe(400);
  });

  it('records when a backup was last downloaded (v0.48)', async () => {
    const res = await api('PATCH', '/settings', { lastBackupAt: '2026-12-23T15:30:00+05:30' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ lastBackupAt: '2026-12-23T10:00:00.000Z' });
    expect((await api('GET', '/settings')).body).toMatchObject({
      lastBackupAt: '2026-12-23T10:00:00.000Z',
    });
    expect((await api('PATCH', '/settings', { lastBackupAt: 'yesterday' })).status).toBe(400);
    expect((await api('PATCH', '/settings', { lastBackupAt: null })).status).toBe(400);
  });
});

describe('health', () => {
  it('responds', async () => {
    expect((await api('GET', '/health')).body).toMatchObject({ ok: true });
  });
});
