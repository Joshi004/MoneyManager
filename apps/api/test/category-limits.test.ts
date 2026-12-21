import {
  addMonths,
  applyRate,
  decimalToScaled,
  type CategoryLimitHistoryResponse,
  type CategoryLimitsResponse,
} from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, categoryId, stubRates } from './helpers';

type Err = { error: { code: string; message: string; field?: string } };

// Limits can only be changed from the current month, so the tests follow the real clock.
const THIS = new Date().toISOString().slice(0, 7);
const NEXT = addMonths(THIS, 1);
const AFTER = addMonths(THIS, 2);
const LAST = addMonths(THIS, -1);

const food = () => categoryId('Food');

const put = (body: Record<string, unknown>) =>
  api<CategoryLimitHistoryResponse & Err>('PUT', '/category-limits', {
    categoryId: food(),
    month: THIS,
    currency: 'INR',
    ...body,
  });

const inEffect = async (month: string) =>
  (await api<CategoryLimitsResponse>('GET', `/category-limits?month=${month}`)).body;

const amountIn = async (month: string, id = food()) =>
  (await inEffect(month)).limits.find((l) => l.categoryId === id)?.amount ?? null;

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM category_limits').run();
  await env.DB.prepare('DELETE FROM fx_rates').run();
});

describe('category limits', () => {
  it('a limit from this month reaches later months, not earlier ones', async () => {
    const res = await put({ amount: 10_000_00 });
    expect(res.status).toBe(200);
    expect(res.body.limits).toHaveLength(1);
    expect(res.body.limits[0]).toMatchObject({
      startMonth: THIS,
      amount: 10_000_00,
      currency: 'INR',
      baseAmount: 10_000_00,
      baseRate: null,
      pacing: 'linear',
    });
    expect(await amountIn(THIS)).toBe(10_000_00);
    expect(await amountIn(AFTER)).toBe(10_000_00);
    expect(await amountIn(LAST)).toBeNull();
    expect((await inEffect(THIS)).baseCurrency).toBe('INR');
  });

  it('only this month: the next month keeps the previous limit', async () => {
    await put({ amount: 10_000_00 });
    const res = await put({ amount: 15_000_00, scope: 'only_month' });
    expect(res.body.limits.map((l) => [l.startMonth, l.amount])).toEqual([
      [NEXT, 10_000_00],
      [THIS, 15_000_00],
    ]);
    expect(await amountIn(THIS)).toBe(15_000_00);
    expect(await amountIn(NEXT)).toBe(10_000_00);
    expect(await amountIn(AFTER)).toBe(10_000_00);
  });

  it('removing a limit from a later month keeps it before then', async () => {
    await put({ amount: 10_000_00 });
    const res = await put({ month: NEXT, amount: null });
    expect(res.status).toBe(200);
    expect(await amountIn(THIS)).toBe(10_000_00);
    expect(await amountIn(NEXT)).toBeNull();
    expect(await amountIn(AFTER)).toBeNull();
    // The history keeps the no-limit row; the month's list leaves it out.
    expect(res.body.limits.map((l) => l.amount)).toEqual([null, 10_000_00]);
  });

  it('a later row is unaffected by changing an earlier month', async () => {
    await put({ month: AFTER, amount: 20_000_00 });
    await put({ amount: 10_000_00 });
    expect(await amountIn(THIS)).toBe(10_000_00);
    expect(await amountIn(NEXT)).toBe(10_000_00);
    expect(await amountIn(AFTER)).toBe(20_000_00);
  });

  it('marks a limit Due at once', async () => {
    const res = await put({ categoryId: categoryId('Rent'), amount: 45_000_00, pacing: 'upfront' });
    expect(res.status).toBe(200);
    expect(res.body.limits[0]).toMatchObject({ pacing: 'upfront' });
  });

  it('converts a foreign limit once, at the current rate, and keeps both amounts', async () => {
    // The default stub: 1 USD = ₹85.50.
    const res = await put({ categoryId: categoryId('Travel'), amount: 100_00, currency: 'usd' });
    expect(res.status).toBe(200);
    const rate = decimalToScaled('85.5');
    expect(res.body.limits[0]).toMatchObject({
      amount: 100_00,
      currency: 'USD',
      baseRate: rate,
      baseAmount: applyRate(100_00, 'USD', 'INR', rate),
    });
    expect(res.body.limits[0]!.baseAmount).toBe(8_550_00);
  });

  it('uses the rate given, and asks for one when no recent rate exists', async () => {
    const given = await put({ amount: 1_500_00, currency: 'AED', baseRate: decimalToScaled('23') });
    expect(given.body.limits[0]).toMatchObject({ baseAmount: 34_500_00 });

    stubRates({});
    const refused = await put({ amount: 1_500_00, currency: 'AED' });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatchObject({ code: 'VALIDATION_ERROR', field: 'baseRate' });
  });

  it('refuses sub-categories, income, system and archived categories', async () => {
    const sub = await put({ categoryId: categoryId('Restaurants'), amount: 1_00 });
    expect(sub.body.error).toMatchObject({ code: 'VALIDATION_ERROR', field: 'categoryId' });

    const income = await put({ categoryId: categoryId('Salary'), amount: 1_00 });
    expect(income.body.error).toMatchObject({ field: 'categoryId' });

    const system = await put({ categoryId: categoryId('Uncategorized'), amount: 1_00 });
    expect(system.body.error).toMatchObject({ field: 'categoryId' });

    const pets = await api<{ id: string }>('POST', '/categories', {
      name: 'Pets limit test',
      kind: 'expense',
    });
    await api('PATCH', `/categories/${pets.body.id}`, { archived: true });
    const archived = await put({ categoryId: pets.body.id, amount: 1_00 });
    expect(archived.body.error).toMatchObject({ field: 'categoryId' });

    const missing = await put({ categoryId: '0194f000-0000-7000-8000-00000000dead', amount: 1_00 });
    expect(missing.status).toBe(404);
  });

  it('refuses a past month and bad input', async () => {
    const past = await put({ month: addMonths(THIS, -2), amount: 1_00 });
    expect(past.status).toBe(400);
    expect(past.body.error).toMatchObject({ field: 'month' });

    const zero = await put({ amount: 0 });
    expect(zero.body.error).toMatchObject({ code: 'VALIDATION_ERROR', field: 'amount' });

    const pacing = await put({ amount: 1_00, pacing: 'weekly' });
    expect(pacing.status).toBe(400);

    const month = await api<Err>('GET', '/category-limits?month=2026-13');
    expect(month.status).toBe(400);
  });

  it('lists a category history newest month first', async () => {
    await put({ amount: 10_000_00 });
    await put({ month: AFTER, amount: 12_000_00 });
    await put({ month: NEXT, amount: 11_000_00 });
    const res = await api<CategoryLimitHistoryResponse>(
      'GET',
      `/category-limits/history?categoryId=${food()}`,
    );
    expect(res.body.limits.map((l) => [l.startMonth, l.amount])).toEqual([
      [AFTER, 12_000_00],
      [NEXT, 11_000_00],
      [THIS, 10_000_00],
    ]);
  });
});
