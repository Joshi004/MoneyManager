import type { Account, LiveMonthDetail, MonthSummaryResponse, Transaction } from '@mm/core';
import { UNACCOUNTED_ID, VALUE_CHANGE_ID, addMonths, currentMonth, lastDayOfMonth } from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, categoryId, createAccount, createTxn } from './helpers';

// Phase 8.7a: Update value (SPEC §6.1, v0.21). Synthetic data only.
type Err = { error?: { code: string; message: string; field?: string } };
type Report = { months: { month: string; income: number | null; spending: number }[] };

const CURRENT = currentMonth();
const LAST = addMonths(CURRENT, -1);
const PREV = addMonths(CURRENT, -2);
const IN_LAST = `${LAST}-15`;

const balanceOf = async (id: string) =>
  (await api<(Account & { balance: number })[]>('GET', '/accounts')).body.find((a) => a.id === id)!
    .balance;
const update = (id: string, body: Record<string, unknown>) =>
  api<Transaction & Err>('POST', `/accounts/${id}/value`, body);

beforeEach(async () => {
  for (const table of [
    'transactions',
    'account_snapshots',
    'month_rates',
    'month_closes',
    'accounts',
  ]) {
    await env.DB.prepare(`DELETE FROM ${table}`).run();
  }
});

describe('Update value', () => {
  it('records money missing from a bank account as Unaccounted, with the reason', async () => {
    const hdfc = await createAccount({ openingDate: `${PREV}-01` });
    await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 1_000_00,
      categoryId: categoryId('Food'),
      date: IN_LAST,
    });
    const res = await update(hdfc.id, {
      date: IN_LAST,
      balance: 97_500_00,
      note: 'ATM withdrawals not recorded',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      date: IN_LAST,
      type: 'expense',
      amount: 1_500_00,
      categoryId: UNACCOUNTED_ID,
      note: 'ATM withdrawals not recorded',
      isAdjustment: true,
      baseAmount: 1_500_00,
    });
    expect(await balanceOf(hdfc.id)).toBe(97_500_00);

    // It is spending nobody recorded: Home and the reports count it.
    const summary = (await api<MonthSummaryResponse>('GET', `/summary?month=${LAST}`)).body;
    expect(summary.base.spending).toBe(2_500_00);
    const report = (await api<Report>('GET', `/reports?from=${LAST}&to=${LAST}`)).body;
    expect(report.months[0]!.spending).toBe(2_500_00);
  });

  it("records an `other` account's new value as a value change: neither income nor spending", async () => {
    const pf = await createAccount({
      name: 'Provident fund',
      type: 'other',
      openingBalance: 5_00_000_00,
      openingDate: `${PREV}-01`,
    });
    const res = await update(pf.id, { date: IN_LAST, balance: 5_12_000_00, note: 'PF statement' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      type: 'income',
      amount: 12_000_00,
      categoryId: VALUE_CHANGE_ID,
      isAdjustment: true,
    });
    expect(await balanceOf(pf.id)).toBe(5_12_000_00);

    const summary = (await api<MonthSummaryResponse>('GET', `/summary?month=${LAST}`)).body;
    expect(summary.base.income).toBe(0);
    const report = (await api<Report>('GET', `/reports?from=${LAST}&to=${LAST}`)).body;
    expect(report.months[0]).toMatchObject({ income: 0, spending: 0 });
    const drill = await api<Transaction[]>(
      'GET',
      `/transactions?kind=income&from=${LAST}-01&to=${lastDayOfMonth(LAST)}`,
    );
    expect(drill.body).toEqual([]);
    // The account's own list still shows it.
    const list = await api<Transaction[]>('GET', `/transactions?accountId=${pf.id}`);
    expect(list.body.map((t) => t.categoryId)).toEqual([VALUE_CHANGE_ID]);
  });

  it('needs a reason and a different balance, on a date the account was open', async () => {
    const hdfc = await createAccount({ openingDate: `${LAST}-01` });
    const blank = await update(hdfc.id, { date: IN_LAST, balance: 1_00, note: ' ' });
    expect(blank.status).toBe(400);
    expect(blank.body.error?.field).toBe('note');
    const same = await update(hdfc.id, { date: IN_LAST, balance: 100_000_00, note: 'Check' });
    expect(same.status).toBe(400);
    expect(same.body.error?.message).toContain('already has this balance');
    const early = await update(hdfc.id, { date: `${PREV}-28`, balance: 1_00, note: 'Check' });
    expect(early.status).toBe(400);
    expect(early.body.error?.field).toBe('date');
  });

  it('is refused in a locked month and on a closed account', async () => {
    const hdfc = await createAccount({ openingDate: `${LAST}-01` });
    await api('PUT', `/months/${LAST}/snapshots`, {
      balances: [{ accountId: hdfc.id, balance: 100_000_00 }],
    });
    expect((await api('POST', `/months/${LAST}/lock`, {})).status).toBe(200);
    const locked = await update(hdfc.id, { date: IN_LAST, balance: 1_00, note: 'Check' });
    expect(locked.status).toBe(409);

    await api('POST', `/accounts/${hdfc.id}/close`, {});
    const closed = await update(hdfc.id, { date: `${CURRENT}-01`, balance: 1_00, note: 'Check' });
    expect(closed.status).toBe(400);
  });

  it("records an `other` account's month-end gap as a value change", async () => {
    const pf = await createAccount({
      name: 'Provident fund',
      type: 'other',
      openingBalance: 5_00_000_00,
      openingDate: `${LAST}-01`,
    });
    await api('PUT', `/months/${LAST}/snapshots`, {
      balances: [{ accountId: pf.id, balance: 5_04_000_00 }],
    });
    const gap = await api<Transaction>('POST', `/months/${LAST}/adjustments`, {
      accountId: pf.id,
    });
    expect(gap.status).toBe(201);
    expect(gap.body).toMatchObject({
      type: 'income',
      amount: 4_000_00,
      categoryId: VALUE_CHANGE_ID,
    });
    const d = (await api<LiveMonthDetail>('GET', `/months/${LAST}`)).body;
    expect(d.tally.accounts.find((r) => r.accountId === pf.id)?.unaccounted).toBe(0);
    expect(d.tally.totals.income).toBe(0);
  });
});
