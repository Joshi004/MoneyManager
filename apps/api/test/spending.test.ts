import {
  UNACCOUNTED_ID,
  VALUE_CHANGE_ID,
  rollUpSpending,
  STARTER_CATEGORIES,
  type ReportResponse,
  type SpendingResponse,
} from '@mm/core';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { api, categoryId, createAccount, createTxn, stubRates } from './helpers';

const M = '2026-09';
const latest = () => ({
  jsdelivr: { date: new Date().toISOString().slice(0, 10), usd: { inr: 85.5, aed: 3.6725 } },
});

const spending = (month: string) => api<SpendingResponse>('GET', `/spending?month=${month}`);
/** Stats' figures for the same month (GET /api/reports), the reference Home must agree with. */
const report = async (month: string) =>
  (await api<ReportResponse>('GET', `/reports?from=${month}&to=${month}`)).body;

async function sql(query: string, ...binds: unknown[]) {
  await env.DB.prepare(query)
    .bind(...binds)
    .run();
}

describe('GET /spending', () => {
  it("equals Stats' spending for the month, by category and in total", async () => {
    stubRates(latest());
    const hdfc = await createAccount({ name: 'HDFC Sp', openingDate: '2026-08-01' });
    const mashreq = await createAccount({
      name: 'Mashreq Sp',
      currency: 'AED',
      openingDate: '2026-08-01',
    });
    const txn = async (body: Record<string, unknown>) => {
      const res = await createTxn({ accountId: hdfc.id, date: `${M}-05`, ...body });
      if (res.status !== 201) throw new Error(JSON.stringify(res.body));
      return res.body;
    };

    // A sub-category, its parent and another day.
    await txn({ type: 'expense', amount: 450_00, categoryId: categoryId('Food delivery') });
    await txn({
      type: 'expense',
      amount: 1_000_00,
      categoryId: categoryId('Food'),
      date: `${M}-12`,
    });
    // A refund larger than the category's expenses.
    await txn({ type: 'expense', amount: 200_00, categoryId: categoryId('Shopping') });
    await txn({
      type: 'refund',
      amount: 700_00,
      categoryId: categoryId('Shopping'),
      date: `${M}-12`,
    });
    // A foreign expense with its base amount, and a legacy one without.
    await txn({
      type: 'expense',
      accountId: mashreq.id,
      amount: 100_00,
      categoryId: categoryId('Travel'),
    });
    const legacy = await txn({
      type: 'expense',
      accountId: mashreq.id,
      amount: 1_00,
      categoryId: categoryId('Travel'),
    });
    await sql(
      'UPDATE transactions SET base_amount = NULL, base_rate = NULL WHERE id = ?',
      legacy.id,
    );
    // A base-currency row saved before Phase 3 counts at its own amount.
    const old = await txn({ type: 'expense', amount: 30_00, categoryId: categoryId('Groceries') });
    await sql('UPDATE transactions SET base_amount = NULL WHERE id = ?', old.id);
    // Unaccounted counts; Value change doesn't.
    await txn({ type: 'expense', amount: 2_500_00, categoryId: UNACCOUNTED_ID });
    const vc = await txn({ type: 'expense', amount: 9_999_00, categoryId: categoryId('Health') });
    await sql('UPDATE transactions SET category_id = ? WHERE id = ?', VALUE_CHANGE_ID, vc.id);
    // Not spending: income, a transfer; not counted: pending, deleted, another month.
    await txn({ type: 'income', amount: 90_000_00, categoryId: categoryId('Salary') });
    await txn({
      type: 'transfer',
      amount: 5_000_00,
      counterAccountId: mashreq.id,
      counterAmount: 200_00,
    });
    await txn({
      type: 'expense',
      amount: 99_00,
      categoryId: categoryId('Food'),
      status: 'pending',
    });
    const gone = await txn({ type: 'expense', amount: 77_00, categoryId: categoryId('Food') });
    expect((await api('DELETE', `/transactions/${gone.id}`)).status).toBeLessThan(300);
    await txn({
      type: 'expense',
      amount: 55_00,
      categoryId: categoryId('Food'),
      date: '2026-10-01',
    });

    const res = await spending(M);
    expect(res.status).toBe(200);
    const r = await report(M);
    const body = res.body;

    expect(body.month).toBe(M);
    expect(body.baseCurrency).toBe('INR');
    expect(body.total).toBe(r.months[0]!.spending);
    expect(rollUpSpending(body.byCategory, STARTER_CATEGORIES)).toEqual(r.categories);
    expect(body.unconvertedCount).toBe(1);
    expect(body.unconvertedCount).toBe(r.unconvertedCount);

    // Each category at its own level, not rolled up.
    const own = Object.fromEntries(body.byCategory.map((c) => [c.categoryId, c.amount]));
    expect(own[categoryId('Food delivery')]).toBe(450_00);
    expect(own[categoryId('Food')]).toBe(1_000_00);
    expect(own[categoryId('Shopping')]).toBe(-500_00);
    expect(own[categoryId('Groceries')]).toBe(30_00);
    expect(own[UNACCOUNTED_ID]).toBe(2_500_00);
    expect(own[VALUE_CHANGE_ID]).toBeUndefined();

    // By day, adding up to the total.
    expect(body.daily.map((d) => d.date)).toEqual([`${M}-05`, `${M}-12`]);
    expect(body.daily.reduce((sum, d) => sum + d.amount, 0)).toBe(body.total);
    expect(body.daily[1]!.amount).toBe(1_000_00 - 700_00);
  });

  it('returns zeros for an empty month', async () => {
    const res = await spending('2030-01');
    expect(res.body).toEqual({
      month: '2030-01',
      baseCurrency: 'INR',
      total: 0,
      byCategory: [],
      daily: [],
      unconvertedCount: 0,
    });
  });

  it('requires a valid month', async () => {
    expect((await spending('2026-13')).status).toBe(400);
    expect((await api('GET', '/spending')).status).toBe(400);
  });
});
