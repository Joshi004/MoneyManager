import { describe, expect, it } from 'vitest';
import type { MonthSummaryResponse } from '@mm/core';
import { api, categoryId, createAccount, createTxn, MONTH } from './helpers';

describe('summary: the owner verification scenario (PLAN Phase 1 🧪 steps 2–8)', () => {
  it('produces the expected balances and per-currency totals', async () => {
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

    const balances = async () => {
      const s = (await api<MonthSummaryResponse>('GET', `/summary?month=${MONTH}`)).body;
      return { s, b: Object.fromEntries(s.balances.map((x) => [x.accountId, x.balance])) };
    };

    await createTxn({
      type: 'expense',
      accountId: card.id,
      amount: 450_00,
      categoryId: categoryId('Food'),
    });
    let { s, b } = await balances();
    expect(b[card.id]).toBe(-5_450_00);
    expect(s.totals).toHaveLength(1);
    expect(s.totals[0]?.spendingByCategory).toEqual([
      { categoryId: categoryId('Food'), name: 'Food', amount: 450_00 },
    ]);

    await createTxn({
      type: 'income',
      accountId: hdfc.id,
      amount: 90_000_00,
      categoryId: categoryId('Salary'),
    });
    ({ b } = await balances());
    expect(b[hdfc.id]).toBe(190_000_00);

    // Pay card bill: the key check, spending is still ₹450.
    await createTxn({
      type: 'transfer',
      accountId: hdfc.id,
      counterAccountId: card.id,
      amount: 5_450_00,
    });
    ({ s, b } = await balances());
    expect(b[card.id]).toBe(0);
    expect(b[hdfc.id]).toBe(184_550_00);
    expect(s.totals[0]?.spending).toBe(450_00);

    // Lend.
    await createTxn({
      type: 'transfer',
      accountId: hdfc.id,
      counterAccountId: lent.id,
      amount: 1_000_00,
    });
    ({ s, b } = await balances());
    expect(b[lent.id]).toBe(1_000_00);
    expect(s.totals[0]?.spending).toBe(450_00);

    // AED stays separate.
    await createTxn({
      type: 'expense',
      accountId: mashreq.id,
      amount: 50_00,
      categoryId: categoryId('Food'),
    });
    ({ s } = await balances());
    expect(s.totals.map((t) => [t.currency, t.spending, t.income])).toEqual([
      ['AED', 50_00, 0],
      ['INR', 450_00, 90_000_00],
    ]);

    // A refund reduces spending; a pending item doesn't count.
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
    ({ s } = await balances());
    expect(s.totals.find((t) => t.currency === 'INR')?.spending).toBe(400_00);
  });

  it('requires a valid month', async () => {
    expect((await api('GET', '/summary')).status).toBe(400);
    expect((await api('GET', '/summary?month=2026-12-01')).status).toBe(400);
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
