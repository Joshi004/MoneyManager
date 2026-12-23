import type {
  Account,
  AccountBalanceAt,
  LiveMonthDetail,
  ResetBalanceResult,
  SpendingResponse,
  Transaction,
} from '@mm/core';
import {
  UNACCOUNTED_ID,
  VALUE_CHANGE_ID,
  addMonths,
  currentMonth,
  lastDayOfMonth,
  todayLocal,
} from '@mm/core';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, categoryId, createAccount, createTxn, stubRates } from './helpers';

// Phase 8.7a: Update value; Phase 11e: Reset balance (SPEC §6.1, v0.21, v0.54). Synthetic data only.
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
  api<ResetBalanceResult & Err>('POST', `/accounts/${id}/value`, body);
const undo = (id: string, r: ResetBalanceResult) =>
  api<Err | null>('POST', `/accounts/${id}/value/undo`, {
    transactionId: r.transaction?.id ?? null,
    openingChange: r.openingChange,
    openingBalance: r.openingBalance,
  });
const at = async (id: string, date: string) =>
  (await api<AccountBalanceAt>('GET', `/accounts/${id}/balance?date=${date}`)).body;

beforeEach(async () => {
  for (const table of [
    'transactions',
    'account_snapshots',
    'month_rates',
    'month_closes',
    'accounts',
    'fx_rates',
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
    expect(res.body).toMatchObject({ openingChange: 0, openingBalance: 100_000_00 });
    expect(res.body.transaction).toMatchObject({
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
    const spending = (await api<SpendingResponse>('GET', `/spending?month=${LAST}`)).body;
    expect(spending.total).toBe(2_500_00);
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
    expect(res.body.openingChange).toBe(0);
    expect(res.body.transaction).toMatchObject({
      type: 'income',
      amount: 12_000_00,
      categoryId: VALUE_CHANGE_ID,
      isAdjustment: true,
    });
    expect(await balanceOf(pf.id)).toBe(5_12_000_00);

    const spending = (await api<SpendingResponse>('GET', `/spending?month=${LAST}`)).body;
    expect(spending.total).toBe(0);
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

/** A month kept from the old sheet, as the history import writes it. */
async function importMonth(month: string) {
  const now = '2026-12-18T00:00:00.000Z';
  await env.DB.prepare(
    `INSERT INTO month_closes (id, month, status, kind, total_cash, counted_expense, unlock_log_json, created_at, updated_at)
     VALUES (?, ?, 'locked', 'snapshot_only', 90000000, 4000000, '[]', ?, ?)`,
  )
    .bind(`close-${month}`, month, now, now)
    .run();
}
async function importSnapshot(accountId: string, month: string, balance: number) {
  const now = '2026-12-18T00:00:00.000Z';
  await env.DB.prepare(
    `INSERT INTO account_snapshots (id, month, account_id, balance, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'import', ?, ?)`,
  )
    .bind(`snap-${accountId}-${month}`, month, accountId, balance, now, now)
    .run();
}

/** Everything a month shows: every month's tally, the months list, spending and Stats. */
async function figures() {
  const months = [PREV, LAST, CURRENT];
  return {
    list: (await api('GET', '/months')).body,
    details: await Promise.all(months.map(async (m) => (await api('GET', `/months/${m}`)).body)),
    spending: await Promise.all(
      months.map(async (m) => (await api('GET', `/spending?month=${m}`)).body),
    ),
    reports: (await api('GET', `/reports?from=${PREV}&to=${CURRENT}`)).body,
  };
}

/**
 * An imported account: opening balance 0, spending in the imported months, last month closed at
 * ₹50,000 by the sheet, ₹2,000 spent this month. The app's balance is −₹5,000; it should be
 * ₹48,000.
 */
async function importedAccount(over: Record<string, unknown> = {}) {
  const account = await createAccount({ openingBalance: 0, openingDate: `${PREV}-01`, ...over });
  const spend = (date: string, amount: number) =>
    createTxn({
      type: 'expense',
      accountId: account.id,
      amount,
      categoryId: categoryId('Food'),
      date,
    });
  await spend(`${PREV}-10`, 1_000_00);
  await spend(IN_LAST, 2_000_00);
  await spend(`${CURRENT}-01`, 2_000_00);
  for (const m of [PREV, LAST]) await importMonth(m);
  await importSnapshot(account.id, PREV, 60_000_00);
  await importSnapshot(account.id, LAST, 50_000_00);
  return account;
}
const TODAY = `${CURRENT}-01`;
const rowOf = async (month: string, id: string) =>
  (await api<LiveMonthDetail>('GET', `/months/${month}`)).body.tally.accounts.find(
    (r) => r.accountId === id,
  )!;

describe('Reset balance', () => {
  afterEach(() => vi.restoreAllMocks());

  it('corrects a wrong start alone: the balance is right and no month, tally or stat changes', async () => {
    const a = await importedAccount();
    const before = await figures();
    expect(await at(a.id, TODAY)).toMatchObject({
      ledger: -5_000_00,
      startOffset: -53_000_00,
      expected: 48_000_00,
      anchor: { month: LAST, balance: 50_000_00 },
      neverChecked: false,
      month: 'open',
      openingBlockedBy: null,
    });
    const res = await update(a.id, {
      date: TODAY,
      balance: 48_000_00,
      note: 'Bank app',
      expectedLedger: -5_000_00,
    });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      openingChange: 53_000_00,
      openingBalance: 53_000_00,
      transaction: null,
    });
    expect(await balanceOf(a.id)).toBe(48_000_00);
    expect((await rowOf(CURRENT, a.id)).expected).toBe(48_000_00);
    expect(await figures()).toEqual(before);

    // Undo: exactly as it was.
    expect((await undo(a.id, res.body)).status).toBe(204);
    expect(await balanceOf(a.id)).toBe(-5_000_00);
    expect(await figures()).toEqual(before);
    // Once only.
    expect((await undo(a.id, res.body)).status).toBe(409);
  });

  it('splits a wrong start and missing money; only the missing money is spending', async () => {
    const a = await importedAccount();
    const before = await figures();
    const spent = async () =>
      (await api<SpendingResponse>('GET', `/spending?month=${CURRENT}`)).body.total;
    const spentBefore = await spent();
    const res = await update(a.id, { date: TODAY, balance: 47_700_00, note: 'Cash used' });
    expect(res.body).toMatchObject({
      openingChange: 53_000_00,
      transaction: { type: 'expense', amount: 300_00, categoryId: UNACCOUNTED_ID, date: TODAY },
    });
    expect(await balanceOf(a.id)).toBe(47_700_00);
    expect((await rowOf(CURRENT, a.id)).expected).toBe(47_700_00);
    expect(await spent()).toBe(spentBefore + 300_00);
    expect(await at(a.id, TODAY)).toMatchObject({
      ledger: 47_700_00,
      expected: 47_700_00,
      startOffset: 0,
      adjustments: [{ id: res.body.transaction!.id, effect: -300_00, note: 'Cash used' }],
    });
    expect((await undo(a.id, res.body)).status).toBe(204);
    expect(await balanceOf(a.id)).toBe(-5_000_00);
    expect(await figures()).toEqual(before);
  });

  describe('on 5 January with December open and November’s balance known', () => {
    // CURRENT plays January, LAST December (open, live), PREV November (imported).
    const JANUARY_5 = `${CURRENT}-05`;
    async function december() {
      const a = await createAccount({ openingBalance: 0, openingDate: `${PREV}-01` });
      for (const [date, amount] of [
        [`${PREV}-10`, 1_000_00],
        [IN_LAST, 2_000_00],
        [`${CURRENT}-02`, 500_00],
      ] as const) {
        const body = { type: 'expense', accountId: a.id, amount, categoryId: categoryId('Food') };
        await createTxn({ ...body, date });
      }
      await importMonth(PREV);
      await importSnapshot(a.id, PREV, 60_000_00);
      return a;
    }
    const month = async (m: string) => (await api('GET', `/months/${m}`)).body;
    const spent = async (m: string) =>
      (await api<SpendingResponse>('GET', `/spending?month=${m}`)).body.total;
    const closeDecember = (id: string, balance: number) =>
      api('PUT', `/months/${LAST}/snapshots`, { balances: [{ accountId: id, balance }] });

    it('a wrong start only: nothing is spent, and December then closes without a gap', async () => {
      const a = await december();
      const before = { december: await month(LAST), spent: await spent(CURRENT) };
      const res = await update(a.id, { date: JANUARY_5, balance: 57_500_00, note: 'Bank app' });
      expect(res.body).toMatchObject({ openingChange: 61_000_00, transaction: null });
      expect({ december: await month(LAST), spent: await spent(CURRENT) }).toEqual(before);
      expect(await rowOf(CURRENT, a.id)).toMatchObject({
        opening: 58_000_00,
        expected: 57_500_00,
      });

      await closeDecember(a.id, 58_000_00);
      expect((await rowOf(LAST, a.id)).unaccounted).toBe(0);
      expect((await api('POST', `/months/${LAST}/lock`, {})).status).toBe(200);
      expect((await rowOf(CURRENT, a.id)).expected).toBe(57_500_00);
      expect(await balanceOf(a.id)).toBe(57_500_00);
    });

    it('money missing in January: counted there once, December closes without a gap', async () => {
      const a = await december();
      const res = await update(a.id, { date: JANUARY_5, balance: 57_200_00, note: 'Cash' });
      expect(res.body).toMatchObject({
        openingChange: 61_000_00,
        transaction: { type: 'expense', amount: 300_00, date: JANUARY_5 },
      });
      await closeDecember(a.id, 58_000_00);
      expect((await rowOf(LAST, a.id)).unaccounted).toBe(0);
      expect((await rowOf(CURRENT, a.id)).expected).toBe(57_200_00);
      expect(await balanceOf(a.id)).toBe(57_200_00);
      expect([await spent(LAST), await spent(CURRENT)]).toEqual([2_000_00, 800_00]);
    });

    it('money missing in December: twice if recorded at its close too, once the reset’s goes', async () => {
      const a = await december();
      const res = await update(a.id, { date: JANUARY_5, balance: 57_200_00, note: 'Cash' });
      await closeDecember(a.id, 57_700_00);
      expect((await rowOf(LAST, a.id)).unaccounted).toBe(300_00);
      // December's balance alone already takes the gap out of what January expects.
      expect((await rowOf(CURRENT, a.id)).expected).toBe(56_900_00);
      expect(await balanceOf(a.id)).toBe(57_200_00);

      // Known limit (SPEC §6.1, v0.56): recorded in both months, ₹300 too low everywhere.
      await api('POST', `/months/${LAST}/adjustments`, { accountId: a.id });
      expect((await rowOf(CURRENT, a.id)).expected).toBe(56_900_00);
      expect(await balanceOf(a.id)).toBe(56_900_00);
      expect([await spent(LAST), await spent(CURRENT)]).toEqual([2_300_00, 800_00]);

      // Deleting the reset's adjustment leaves the gap in December only, and all is right.
      await api('DELETE', `/transactions/${res.body.transaction!.id}`);
      expect((await rowOf(LAST, a.id)).unaccounted).toBe(0);
      expect((await rowOf(CURRENT, a.id)).expected).toBe(57_200_00);
      expect(await balanceOf(a.id)).toBe(57_200_00);
      expect([await spent(LAST), await spent(CURRENT)]).toEqual([2_300_00, 500_00]);
    });
  });

  it('asks an account never checked which part it is', async () => {
    const card = await createAccount({
      name: 'Card',
      type: 'credit_card',
      openingBalance: 0,
      openingDate: `${LAST}-01`,
    });
    expect((await at(card.id, TODAY)).neverChecked).toBe(true);
    const start = await update(card.id, {
      date: TODAY,
      balance: -18_000_00,
      note: 'Existing debt',
      mode: 'opening',
    });
    expect(start.body).toEqual({
      openingChange: -18_000_00,
      openingBalance: -18_000_00,
      transaction: null,
    });
    const spending = (await api<SpendingResponse>('GET', `/spending?month=${CURRENT}`)).body;
    expect(spending.total).toBe(0);
    await undo(card.id, start.body);

    const spent = await update(card.id, { date: TODAY, balance: -500_00, note: 'Not recorded' });
    expect(spent.body).toMatchObject({
      openingChange: 0,
      transaction: { type: 'expense', amount: 500_00 },
    });
    // Checked now: a second one can't move the start.
    const again = await update(card.id, {
      date: TODAY,
      balance: 0,
      note: 'Check',
      mode: 'opening',
    });
    expect(again.status).toBe(400);
  });

  it('corrects only the starting balance in an imported month, and never its actual balance', async () => {
    const a = await importedAccount();
    const before = await figures();
    const res = await update(a.id, {
      date: lastDayOfMonth(LAST),
      balance: 49_000_00,
      note: 'Statement',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ openingChange: 52_000_00, transaction: null });
    expect((await at(a.id, lastDayOfMonth(LAST))).ledger).toBe(49_000_00);
    expect(await figures()).toEqual(before);
  });

  it('a locked live month blocks a corrected start only if it opens from it', async () => {
    const a = await createAccount({ openingBalance: 0, openingDate: `${LAST}-01` });
    await api('PUT', `/months/${LAST}/snapshots`, {
      balances: [{ accountId: a.id, balance: 5_000_00 }],
    });
    // Open: its own gap would silently disappear.
    const open = await update(a.id, { date: TODAY, balance: 5_000_00, note: 'Check' });
    expect(open.status).toBe(409);
    expect((await api('POST', `/months/${LAST}/lock`, {})).status).toBe(200);
    const locked = await update(a.id, { date: TODAY, balance: 5_000_00, note: 'Check' });
    expect(locked.status).toBe(409);
    expect(locked.body.error?.message).toContain('month close');
    expect(await balanceOf(a.id)).toBe(0);

    // With an actual balance for the month before it, the locked month opens from that.
    await importSnapshot(a.id, PREV, 0);
    const before = await figures();
    const res = await update(a.id, { date: TODAY, balance: 5_000_00, note: 'Check' });
    expect(res.body).toMatchObject({ openingChange: 5_000_00, transaction: null });
    expect(await figures()).toEqual(before);
  });

  it("stays in a foreign account's own currency, valued at the current rate", async () => {
    stubRates({ jsdelivr: { date: todayLocal(), usd: { inr: 90, aed: 3.6, usd: 1 } } });
    const a = await importedAccount({ name: 'Dubai', currency: 'AED' });
    const res = await update(a.id, { date: TODAY, balance: 47_900_00, note: 'Fees' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      openingChange: 53_000_00,
      transaction: { currency: 'AED', amount: 100_00, baseAmount: 2_500_00 },
    });
    expect(await balanceOf(a.id)).toBe(47_900_00);
  });

  it('refuses an outdated preview and writes nothing', async () => {
    const a = await importedAccount();
    const res = await update(a.id, {
      date: TODAY,
      balance: 48_000_00,
      note: 'Bank app',
      expectedLedger: -4_000_00,
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ field: 'expectedLedger' });
    expect(await balanceOf(a.id)).toBe(-5_000_00);
  });

  it('refuses an undo once either part was changed, and undoes nothing', async () => {
    const a = await importedAccount();
    const first = await update(a.id, { date: TODAY, balance: 47_700_00, note: 'Cash used' });
    const id = first.body.transaction!.id;
    expect((await api('PATCH', `/transactions/${id}`, { note: 'ATM' })).status).toBe(200);
    const edited = await undo(a.id, first.body);
    expect(edited.status).toBe(409);
    expect(edited.body?.error?.message).toContain('edited or deleted');
    expect(await balanceOf(a.id)).toBe(47_700_00);

    const second = await update(a.id, { date: TODAY, balance: 47_000_00, note: 'More' });
    await api('DELETE', `/transactions/${second.body.transaction!.id}`);
    expect((await undo(a.id, second.body)).status).toBe(409);

    // A two-part reset whose starting balance was edited since: the adjustment stays too.
    const other = { ...second.body, openingChange: 1_00, openingBalance: 1_00 };
    expect((await undo(a.id, other)).status).toBe(409);
  });

  it('refuses an undo when the starting balance or a lock came after it', async () => {
    const a = await createAccount({ openingBalance: 0, openingDate: `${LAST}-01` });
    const start = await update(a.id, {
      date: IN_LAST,
      balance: 9_000_00,
      note: 'Start',
      mode: 'opening',
    });
    await api('PATCH', `/accounts/${a.id}`, { openingBalance: 9_500_00 });
    expect((await undo(a.id, start.body)).status).toBe(409);
    await api('PATCH', `/accounts/${a.id}`, { openingBalance: 9_000_00 });
    await api('PUT', `/months/${LAST}/snapshots`, {
      balances: [{ accountId: a.id, balance: 9_000_00 }],
    });
    expect((await api('POST', `/months/${LAST}/lock`, {})).status).toBe(200);
    const locked = await undo(a.id, start.body);
    expect(locked.status).toBe(409);
    expect(await balanceOf(a.id)).toBe(9_000_00);
  });

  it('needs a known account and a date to give a balance', async () => {
    expect((await api('GET', '/accounts/nope/balance?date=2026-12-01')).status).toBe(404);
    const a = await createAccount({});
    expect((await api('GET', `/accounts/${a.id}/balance`)).status).toBe(400);
  });
});
