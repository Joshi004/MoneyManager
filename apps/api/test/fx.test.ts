import type {
  FxRateResponse,
  JobRun,
  JobsResponse,
  ReportResponse,
  SpendingResponse,
  Transaction,
} from '@mm/core';
import { decimalToScaled, scaledToDecimal } from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, categoryId, createAccount, createTxn, DAY, MONTH, stubRates } from './helpers';

// Synthetic rates per USD. 1 AED = 85.5 / 3.6725 INR = 23.2811436351 INR.
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const latest = (usd: Record<string, number> = { inr: 85.5, aed: 3.6725 }, date = today) => ({
  jsdelivr: { date, usd },
});
const AED_INR = 232_811_436_351; // scaled by 10¹⁰

const rateRows = async () =>
  (
    await env.DB.prepare(
      'SELECT currency, rate_scaled, rate_date, source FROM fx_rates ORDER BY currency',
    ).all<{ currency: string; rate_scaled: number; rate_date: string; source: string }>()
  ).results;

const food = () => categoryId('Food');

type Balance = { id: string; balance: number; baseBalance: number | null; rateDate: string | null };
/** Every account's balance with its base-currency equivalent (GET /api/accounts). */
const balances = async () => (await api<Balance[]>('GET', '/accounts')).body;
/** The month in the base currency, as Home (GET /api/spending) and Stats (GET /api/reports) read it. */
const monthFigures = async (month: string) => {
  const spending = (await api<SpendingResponse>('GET', `/spending?month=${month}`)).body;
  const report = (await api<ReportResponse>('GET', `/reports?from=${month}&to=${month}`)).body;
  const m = report.months[0]!;
  return {
    spending: spending.total,
    unconvertedCount: spending.unconvertedCount,
    report: { income: m.income, spending: m.spending },
  };
};

type Err = { error?: { code: string; message: string; field?: string } };

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM fx_rates').run();
});

describe('the rate stored on a transaction', () => {
  it('needs no rate when everything is in the base currency', async () => {
    const spy = stubRates({});
    const hdfc = await createAccount();
    const t = await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 450_00,
      categoryId: food(),
    });
    expect(t.body).toMatchObject({ baseAmount: 450_00, baseRate: null, counterBaseAmount: null });
    expect(spy).not.toHaveBeenCalled();
  });

  it('uses the current rate, fetching it once when there is none, and keeps one row per currency', async () => {
    const spy = stubRates(latest());
    const mashreq = await createAccount({ name: 'Mashreq', currency: 'AED' });
    const t = await createTxn({
      type: 'expense',
      accountId: mashreq.id,
      amount: 100_00,
      categoryId: food(),
    });
    // AED 100 × 23.2811… = ₹2,328.11
    expect(t.body).toMatchObject({ currency: 'AED', baseAmount: 2328_11, baseRate: AED_INR });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await rateRows()).toEqual([
      { currency: 'AED', rate_scaled: 36_725_000_000, rate_date: today, source: 'jsdelivr' },
      { currency: 'INR', rate_scaled: 855_000_000_000, rate_date: today, source: 'jsdelivr' },
    ]);

    spy.mockClear();
    await createTxn({ type: 'expense', accountId: mashreq.id, amount: 1_00, categoryId: food() });
    expect(spy).not.toHaveBeenCalled();
    expect(await rateRows()).toHaveLength(2);
  });

  it('uses the rate the owner gives', async () => {
    stubRates(latest());
    const mashreq = await createAccount({ name: 'Mashreq given', currency: 'AED' });
    const t = await createTxn({
      type: 'expense',
      accountId: mashreq.id,
      amount: 100_00,
      categoryId: food(),
      baseRate: decimalToScaled('23'),
    });
    expect(t.body).toMatchObject({ baseAmount: 2300_00, baseRate: 230_000_000_000 });
  });

  it('asks for the rate when the current one is over 7 days old and no source answers', async () => {
    stubRates({});
    await env.DB.prepare(
      `INSERT INTO fx_rates (id, currency, rate_scaled, rate_date, source, created_at, updated_at)
       VALUES ('0194f000-0000-7000-8000-00000000fa01', 'AED', 36725000000, ?1, 'jsdelivr', ?1, ?1),
              ('0194f000-0000-7000-8000-00000000fa02', 'INR', 855000000000, ?1, 'jsdelivr', ?1, ?1)`,
    )
      .bind(daysAgo(8))
      .run();
    const mashreq = await createAccount({ name: 'Mashreq stale', currency: 'AED' });
    const body = { type: 'expense', accountId: mashreq.id, amount: 10_00, categoryId: food() };
    const refused = await api<Err>('POST', '/transactions', { date: DAY, ...body });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatchObject({
      field: 'baseRate',
      message: 'No recent exchange rate: enter how much 1 AED is in INR',
    });
    const given = await createTxn({ ...body, baseRate: decimalToScaled('23.5') });
    expect(given.body.baseAmount).toBe(235_00);

    // The form still gets the old rate as a suggestion, marked as not fresh.
    const rate = await api<FxRateResponse>('GET', '/fx/rate?from=AED&to=INR');
    expect(rate.body).toMatchObject({ fresh: false, rateDate: daysAgo(8) });
  });

  it('keeps its rate on edit, even after the current rate changes', async () => {
    stubRates(latest());
    const mashreq = await createAccount({ name: 'Mashreq edit', currency: 'AED' });
    const t = await createTxn({
      type: 'expense',
      accountId: mashreq.id,
      amount: 100_00,
      categoryId: food(),
    });

    // The rupee weakens: the job updates the current rate.
    stubRates(latest({ inr: 90, aed: 3.6725 }));
    expect((await api<JobRun>('POST', '/jobs/fx-rates/run')).body.status).toBe('success');

    const patch = (body: Record<string, unknown>) =>
      api<Transaction>('PATCH', `/transactions/${t.body.id}`, body);
    expect((await patch({ note: 'groceries' })).body).toMatchObject({
      baseRate: AED_INR,
      baseAmount: 2328_11,
    });
    // A new amount uses the stored rate too.
    expect((await patch({ amount: 200_00 })).body).toMatchObject({
      baseRate: AED_INR,
      baseAmount: 4656_23,
    });
    // A rate the owner enters replaces it.
    expect((await patch({ baseRate: decimalToScaled('24') })).body).toMatchObject({
      baseRate: 240_000_000_000,
      baseAmount: 4800_00,
    });
    // Moving it to an INR account drops the rate.
    const hdfc = await createAccount({ name: 'HDFC edit' });
    expect((await patch({ accountId: hdfc.id })).body).toMatchObject({
      currency: 'INR',
      baseRate: null,
      baseAmount: 200_00,
    });
  });

  it('falls back to Frankfurter when jsDelivr fails, deriving AED from the peg', async () => {
    const spy = stubRates({
      jsdelivr: 503,
      frankfurter: { amount: 1, base: 'USD', date: daysAgo(1), rates: { INR: 83 } },
    });
    const mashreq = await createAccount({ name: 'Mashreq fallback', currency: 'AED' });
    const t = await createTxn({
      type: 'income',
      accountId: mashreq.id,
      amount: 3_672_50,
      categoryId: categoryId('Salary'),
    });
    // AED 3,672.50 = USD 1,000 = ₹83,000
    expect(t.body.baseAmount).toBe(83_000_00);
    expect(spy.mock.calls.map((c) => new URL(String(c[0])).host)).toEqual([
      'cdn.jsdelivr.net',
      'latest.currency-api.pages.dev',
      'api.frankfurter.dev',
    ]);
    expect(await rateRows()).toEqual([
      { currency: 'AED', rate_scaled: 36_725_000_000, rate_date: daysAgo(1), source: 'peg' },
      {
        currency: 'INR',
        rate_scaled: 830_000_000_000,
        rate_date: daysAgo(1),
        source: 'frankfurter',
      },
    ]);
  });

  it('returns the current cross rate for the form, or 404 when there is none', async () => {
    stubRates(latest());
    const ok = await api<FxRateResponse>('GET', '/fx/rate?from=usd&to=INR');
    expect(ok.body).toMatchObject({
      from: 'USD',
      to: 'INR',
      rate: '85.5',
      rateDate: today,
      fresh: true,
    });
    stubRates({});
    const none = await api<Err>('GET', '/fx/rate?from=GBP&to=INR');
    expect(none.status).toBe(404);
    expect(none.body.error?.code).toBe('NOT_FOUND');
  });
});

describe('a spend in another currency', () => {
  it('stores the original amount, the actual charge and the estimate flag; no rate on an INR card', async () => {
    stubRates({});
    const card = await createAccount({ name: 'HDFC Card', type: 'credit_card', openingBalance: 0 });
    const t = await createTxn({
      type: 'expense',
      accountId: card.id,
      amount: 1712_00,
      originalAmount: 20_00,
      originalCurrency: 'usd',
      amountIsEstimate: false,
      categoryId: categoryId('Shopping'),
    });
    expect(t.body).toMatchObject({
      currency: 'INR',
      amount: 1712_00,
      originalAmount: 20_00,
      originalCurrency: 'USD',
      amountIsEstimate: false,
      baseAmount: 1712_00,
      baseRate: null,
    });
    const patch = (body: Record<string, unknown>) =>
      api<Transaction>('PATCH', `/transactions/${t.body.id}`, body);
    expect((await patch({ amountIsEstimate: true })).body.amountIsEstimate).toBe(true);
    expect((await patch({ originalAmount: null, originalCurrency: null })).body).toMatchObject({
      originalAmount: null,
      originalCurrency: null,
      amountIsEstimate: false,
    });
  });
});

describe('cross-currency transfers', () => {
  it('AED → INR: the sent side at the rate, the received side exact; balances, no spending', async () => {
    stubRates(latest());
    const mashreq = await createAccount({
      name: 'Mashreq T',
      currency: 'AED',
      openingBalance: 5_000_00,
    });
    const hdfc = await createAccount({ name: 'HDFC T', openingBalance: 0 });
    const before = await monthFigures(MONTH);
    const t = await createTxn({
      type: 'transfer',
      accountId: mashreq.id,
      counterAccountId: hdfc.id,
      amount: 1_000_00,
      counterAmount: 23_000_00,
    });
    expect(t.status).toBe(201);
    expect(t.body).toMatchObject({
      counterAmount: 23_000_00,
      baseRate: AED_INR,
      baseAmount: 23_281_14,
      counterBaseAmount: 23_000_00,
    });
    const all = await balances();
    const bal = (id: string) => all.find((b) => b.id === id)!;
    // Today's AED 4,000 at the current rate.
    expect(bal(mashreq.id)).toMatchObject({
      balance: 4_000_00,
      baseBalance: 93_124_57,
      rateDate: today,
    });
    expect(bal(hdfc.id)).toMatchObject({
      balance: 23_000_00,
      baseBalance: 23_000_00,
      rateDate: null,
    });
    // Transfers are neither spending nor income.
    expect(await monthFigures(MONTH)).toEqual(before);
  });

  it('INR → AED: the received side is converted at the rate', async () => {
    stubRates(latest());
    const hdfc = await createAccount({ name: 'HDFC R' });
    const mashreq = await createAccount({ name: 'Mashreq R', currency: 'AED', openingBalance: 0 });
    const t = await createTxn({
      type: 'transfer',
      accountId: hdfc.id,
      counterAccountId: mashreq.id,
      amount: 23_500_00,
      counterAmount: 1_000_00,
    });
    expect(t.body).toMatchObject({
      baseAmount: 23_500_00,
      counterBaseAmount: 23_281_14,
      baseRate: AED_INR,
    });
  });

  it('keeps the received amount equal to the sent amount for same-currency transfers', async () => {
    stubRates({});
    const a = await createAccount({ name: 'A' });
    const b = await createAccount({ name: 'B' });
    const t = await createTxn({
      type: 'transfer',
      accountId: a.id,
      counterAccountId: b.id,
      amount: 500_00,
      counterAmount: 1,
    });
    expect(t.body).toMatchObject({
      counterAmount: 500_00,
      baseAmount: 500_00,
      counterBaseAmount: 500_00,
      baseRate: null,
    });
  });
});

describe('month totals in the base currency', () => {
  it('totals base amounts and counts foreign rows saved without one', async () => {
    stubRates(latest());
    const acc = await createAccount({
      name: 'Mashreq S',
      currency: 'AED',
      openingDate: '2026-10-01',
    });
    const hdfc = await createAccount({ name: 'HDFC S', openingDate: '2026-10-01' });
    const txn = (accountId: string, amount: number, date: string) =>
      createTxn({ type: 'expense', accountId, amount, categoryId: food(), date });
    await txn(acc.id, 100_00, '2026-10-05');
    await txn(hdfc.id, 500_00, '2026-10-06');
    const legacy = await txn(acc.id, 1_00, '2026-10-07');
    // A foreign row from before Phase 3 has no base amount.
    await env.DB.prepare(
      'UPDATE transactions SET base_amount = NULL, base_rate = NULL WHERE id = ?',
    )
      .bind(legacy.body.id)
      .run();
    const s = (await api<SpendingResponse>('GET', '/spending?month=2026-10')).body;
    expect(s.baseCurrency).toBe('INR');
    expect(s.total).toBe(2828_11);
    expect(s.unconvertedCount).toBe(1);
    expect(await monthFigures('2026-10')).toMatchObject({
      report: { spending: 2828_11 },
      unconvertedCount: 1,
    });
  });
});

describe('jobs', () => {
  it('updates each currency in place, never moving a rate back to an older date', async () => {
    stubRates(latest({ inr: 85.5, aed: 3.6725 }, daysAgo(1)));
    await createAccount({ name: 'Mashreq J', currency: 'AED' });
    let run = (await api<JobRun>('POST', '/jobs/fx-rates/run')).body;
    expect(run.status).toBe('success');
    expect(run.message).toBe(`Updated AED, INR to the ${daysAgo(1)} rates from jsDelivr.`);

    stubRates(latest({ inr: 86, aed: 3.6725 }));
    await api('POST', '/jobs/fx-rates/run');
    const summary = async () =>
      (await rateRows()).map((r) => [r.currency, scaledToDecimal(r.rate_scaled), r.rate_date]);
    expect(await summary()).toEqual([
      ['AED', '3.6725', today],
      ['INR', '86', today],
    ]);

    // A source answering with an older date doesn't overwrite.
    stubRates({
      jsdelivr: 503,
      frankfurter: { amount: 1, base: 'USD', date: daysAgo(3), rates: { INR: 80 } },
    });
    run = (await api<JobRun>('POST', '/jobs/fx-rates/run')).body;
    expect(run.message).toContain('Fallback used');
    expect(await summary()).toEqual([
      ['AED', '3.6725', today],
      ['INR', '86', today],
    ]);
  });

  it('logs a failed run when every source fails, and lists runs', async () => {
    stubRates({});
    const run = (await api<JobRun>('POST', '/jobs/fx-rates/run')).body;
    expect(run.status).toBe('failed');
    expect(run.message).toContain('No exchange-rate source answered');
    const jobs = (await api<JobsResponse>('GET', '/jobs')).body;
    expect(jobs.jobs[0]).toMatchObject({
      name: 'fx-rates',
      label: 'Exchange rates',
      lastRun: { id: run.id, status: 'failed' },
    });
    expect(jobs.jobs[0]?.lastSuccessAt).not.toBeNull();
    expect(jobs.recent[0]?.id).toBe(run.id);
  });

  it('rejects an unknown job', async () => {
    expect((await api('POST', '/jobs/nope/run')).status).toBe(400);
  });

  it('runs the job registered for the Cron Trigger', async () => {
    stubRates(latest());
    const { default: worker } = await import('../src/index');
    const { createScheduledController, createExecutionContext, waitOnExecutionContext } =
      await import('cloudflare:test');
    const ctx = createExecutionContext();
    worker.scheduled(createScheduledController({ cron: '0 1 * * *' }), env, ctx);
    await waitOnExecutionContext(ctx);
    const last = (await api<JobsResponse>('GET', '/jobs')).body.jobs[0]?.lastRun;
    expect(last?.status).toBe('success');
    expect(last?.message).toContain('rates from jsDelivr');
  });
});
