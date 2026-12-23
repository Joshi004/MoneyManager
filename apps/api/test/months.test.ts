import type { LiveMonthDetail, MonthListItem, Transaction } from '@mm/core';
import { UNACCOUNTED_ID, addMonths, currentMonth, lastDayOfMonth } from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, categoryId, createAccount, createTxn, stubRates } from './helpers';

// Synthetic data only. Months are relative to today: LAST has ended, CURRENT hasn't.
const CURRENT = currentMonth();
const LAST = addMonths(CURRENT, -1);
const PREV = addMonths(CURRENT, -2);
const LAST_END = lastDayOfMonth(LAST);
const AED_INR = 232_811_436_351; // 85.5 / 3.6725, scaled by 10¹⁰

type Err = { error?: { code: string; message: string; field?: string } };
type Detail = LiveMonthDetail & Err;

const food = () => categoryId('Food');
const detail = async (month = LAST) => (await api<Detail>('GET', `/months/${month}`)).body;
const putSnapshots = (balances: { accountId: string; balance: number }[], month = LAST) =>
  api<Detail>('PUT', `/months/${month}/snapshots`, { balances });
const lock = (notes?: string, month = LAST) =>
  api<Detail>('POST', `/months/${month}/lock`, notes ? { notes } : {});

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

/** HDFC with ₹100,000 from PREV and a ₹2,000 spend in LAST. */
async function hdfcScenario() {
  const hdfc = await createAccount({ openingDate: `${PREV}-01` });
  await createTxn({
    type: 'expense',
    accountId: hdfc.id,
    amount: 2_000_00,
    categoryId: food(),
    date: `${LAST}-10`,
  });
  return hdfc;
}

describe('the draft tally and gaps', () => {
  it('shows each account expected balance and what blocks locking', async () => {
    const hdfc = await hdfcScenario();
    const d = await detail();
    expect(d).toMatchObject({ month: LAST, status: 'open', ended: true, canLock: false });
    expect(d.tally.accounts[0]).toMatchObject({
      accountId: hdfc.id,
      opening: 100_000_00,
      expected: 98_000_00,
      actual: null,
    });
    expect(d.lockBlockers).toEqual(['Enter the actual balance for HDFC.']);
  });

  it('shows ₹500 unaccounted when the actual balance is ₹500 lower, and records it as Unaccounted', async () => {
    const hdfc = await hdfcScenario();
    const saved = await putSnapshots([{ accountId: hdfc.id, balance: 97_500_00 }]);
    expect(saved.status).toBe(200);
    expect(saved.body.tally.accounts[0]!.unaccounted).toBe(500_00);
    expect(saved.body.tally.totals.unaccountedSpend).toBe(500_00);
    expect(saved.body.canLock).toBe(true);

    const adj = await api<Transaction & Err>('POST', `/months/${LAST}/adjustments`, {
      accountId: hdfc.id,
    });
    expect(adj.status).toBe(201);
    expect(adj.body).toMatchObject({
      type: 'expense',
      amount: 500_00,
      baseAmount: 500_00,
      categoryId: UNACCOUNTED_ID,
      isAdjustment: true,
      date: LAST_END,
    });

    const after = await detail();
    expect(after.tally.accounts[0]!.unaccounted).toBe(0);
    expect(after.tally.totals.unaccountedSpend).toBe(0);
    expect(after.tally.spendingByCategory).toContainEqual({
      categoryId: UNACCOUNTED_ID,
      name: 'Unaccounted',
      amount: 500_00,
    });

    const again = await api<Err>('POST', `/months/${LAST}/adjustments`, { accountId: hdfc.id });
    expect(again.status).toBe(400);
    expect(again.body.error?.message).toBe('HDFC has no gap to record');
  });

  it('records more money than expected as Unaccounted income', async () => {
    const hdfc = await hdfcScenario();
    await putSnapshots([{ accountId: hdfc.id, balance: 98_300_00 }]);
    const adj = await api<Transaction>('POST', `/months/${LAST}/adjustments`, {
      accountId: hdfc.id,
    });
    expect(adj.body).toMatchObject({ type: 'income', amount: 300_00, categoryId: UNACCOUNTED_ID });
  });

  it('keeps a reason in the note (trimmed); 201 without one; 400 over 200 characters', async () => {
    const hdfc = await hdfcScenario();
    await putSnapshots([{ accountId: hdfc.id, balance: 97_500_00 }]);
    const tooLong = await api<Err>('POST', `/months/${LAST}/adjustments`, {
      accountId: hdfc.id,
      reason: 'x'.repeat(201),
    });
    expect(tooLong.status).toBe(400);
    const adj = await api<Transaction>('POST', `/months/${LAST}/adjustments`, {
      accountId: hdfc.id,
      reason: '  Cash spends at the market  ',
    });
    expect(adj.status).toBe(201);
    expect(adj.body.note).toMatch(/^Month-end gap, .+: Cash spends at the market$/);

    // Without a reason (and with an empty one) the note is as before.
    await putSnapshots([{ accountId: hdfc.id, balance: 97_400_00 }]);
    const plain = await api<Transaction>('POST', `/months/${LAST}/adjustments`, {
      accountId: hdfc.id,
      reason: '   ',
    });
    expect(plain.status).toBe(201);
    expect(plain.body.note).toMatch(/^Month-end gap, [A-Za-z]+ \d{4}$/);
  });

  it('refuses a gap without an actual balance, and unknown accounts in snapshots', async () => {
    const hdfc = await hdfcScenario();
    const adj = await api<Err>('POST', `/months/${LAST}/adjustments`, { accountId: hdfc.id });
    expect(adj.status).toBe(400);
    expect(adj.body.error?.message).toBe("Enter HDFC's actual balance first");
    const bad = await putSnapshots([
      { accountId: '0194f000-0000-7000-8000-00000000ffff', balance: 1 },
    ]);
    expect(bad.status).toBe(400);
  });

  it('stores where each balance came from: typed unless it says statement (SPEC v0.54)', async () => {
    const hdfc = await hdfcScenario();
    const put = (balance: Record<string, unknown>) =>
      api<Err>('PUT', `/months/${LAST}/snapshots`, {
        balances: [{ accountId: hdfc.id, ...balance }],
      });
    const stored = () =>
      env.DB.prepare('SELECT balance, source FROM account_snapshots WHERE month = ?')
        .bind(LAST)
        .all();

    expect((await put({ balance: 98_000_00, source: 'statement' })).status).toBe(200);
    expect((await stored()).results).toEqual([{ balance: 98_000_00, source: 'statement' }]);
    // Typed over it, as the web app sends it today (no source).
    expect((await put({ balance: 97_000_00 })).status).toBe(200);
    expect((await stored()).results).toEqual([{ balance: 97_000_00, source: 'manual' }]);
    // `import` belongs to the history import only.
    expect((await put({ balance: 1, source: 'import' })).status).toBe(400);
  });

  it('uses the previous month snapshot as the opening balance', async () => {
    const hdfc = await hdfcScenario();
    await putSnapshots([{ accountId: hdfc.id, balance: 99_000_00 }], PREV);
    const d = await detail();
    expect(d.tally.accounts[0]).toMatchObject({
      opening: 99_000_00,
      openingSource: 'snapshot',
      expected: 97_000_00,
    });
  });
});

describe('locking', () => {
  async function lockedScenario() {
    const hdfc = await hdfcScenario();
    await putSnapshots([{ accountId: hdfc.id, balance: 98_000_00 }]);
    const locked = await lock('All matched');
    expect(locked.status).toBe(200);
    return { hdfc, locked: locked.body };
  }

  it('locks an ended month and stores its figures', async () => {
    const { locked } = await lockedScenario();
    expect(locked).toMatchObject({ status: 'locked', notes: 'All matched', canLock: false });
    expect(locked.lockedAt).not.toBeNull();
    const list = (await api<MonthListItem[]>('GET', '/months')).body;
    expect(list.find((m) => m.month === LAST)).toMatchObject({
      status: 'locked',
      headline: { totalCash: 98_000_00, countedExpense: 2_000_00, unaccountedSpend: 0 },
    });
    expect(list.find((m) => m.month === PREV)).toMatchObject({ status: 'open', headline: null });
    // SPEC v0.41: the month-end net worth for the Net worth page (no holdings, no other accounts).
    expect(list.find((m) => m.month === LAST)!.headline).toMatchObject({
      assetValue: 0,
      marketGain: 0,
      cashAssetEq: 98_000_00,
    });
    expect(list.map((m) => m.month)).toEqual([...list.map((m) => m.month)].sort().reverse());
    expect((await lock()).status).toBe(409);
  });

  it('stores the legacy figures of SPEC v0.7 as columns', async () => {
    await lockedScenario();
    const row = await env.DB.prepare(
      `SELECT legacy_total_cash, total_reduction, deficit, fixed_income, other_income, invested,
              realized_passive_income, market_gain FROM month_closes WHERE month = ?`,
    )
      .bind(LAST)
      .first();
    // Total Reduction 2,000 = counted expense 2,000, so Deficit = 0 + 2,000 − 2,000 = 0.
    expect(row).toEqual({
      legacy_total_cash: 98_000_00,
      total_reduction: 2_000_00,
      deficit: 0,
      fixed_income: 0,
      other_income: 0,
      invested: 0,
      realized_passive_income: 0,
      market_gain: 0,
    });
  });

  it('refuses to lock a month that has not ended or is incomplete', async () => {
    await hdfcScenario();
    const incomplete = await lock();
    expect(incomplete.status).toBe(409);
    expect(incomplete.body.error?.message).toContain('Enter the actual balance for HDFC.');
    const current = await lock(undefined, CURRENT);
    expect(current.status).toBe(409);
    expect(current.body.error?.message).toContain('hasn’t ended yet');
  });

  it('blocks creating, editing and deleting transactions in a locked month', async () => {
    const { hdfc } = await lockedScenario();
    const [inLocked] = (await api<Transaction[]>('GET', `/transactions?month=${LAST}`)).body;

    const create = await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 1_00,
      categoryId: food(),
      date: `${LAST}-15`,
    });
    expect(create.status).toBe(409);
    expect(create.body.error).toMatchObject({ code: 'CONFLICT' });
    expect(create.body.error?.message).toMatch(
      /is locked\. Unlock it to change its transactions\.$/,
    );

    expect((await api('PATCH', `/transactions/${inLocked!.id}`, { amount: 1_00 })).status).toBe(
      409,
    );
    expect((await api('DELETE', `/transactions/${inLocked!.id}`)).status).toBe(409);

    // Moving a transaction from an open month into the locked one is blocked too.
    const open = await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 1_00,
      categoryId: food(),
      date: `${CURRENT}-01`,
    });
    expect(open.status).toBe(201);
    expect(
      (await api('PATCH', `/transactions/${open.body.id}`, { date: `${LAST}-20` })).status,
    ).toBe(409);
    expect((await api('PATCH', `/transactions/${open.body.id}`, { amount: 2_00 })).status).toBe(
      200,
    );

    expect((await putSnapshots([{ accountId: hdfc.id, balance: 1 }])).status).toBe(409);
    expect((await api('POST', `/months/${LAST}/adjustments`, { accountId: hdfc.id })).status).toBe(
      409,
    );
  });

  it('blocks opening-balance and opening-date changes that would alter a locked month', async () => {
    const { hdfc } = await lockedScenario();
    const balance = await api<Err>('PATCH', `/accounts/${hdfc.id}`, { openingBalance: 1_00 });
    expect(balance.status).toBe(409);
    expect(balance.body.error?.message).toContain('is locked, and this change would alter it');
    expect((await api('PATCH', `/accounts/${hdfc.id}`, { name: 'HDFC Savings' })).status).toBe(200);
  });

  it('keeps the stored figures when earlier data changes', async () => {
    const { hdfc, locked } = await lockedScenario();
    // PREV is open: a spend there changes LAST's computed opening balance, not its stored figures.
    await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 700_00,
      categoryId: food(),
      date: `${PREV}-05`,
    });
    const d = await detail();
    expect(d.tally).toEqual(locked.tally);
    expect(d.tally.accounts[0]!.opening).toBe(100_000_00);
  });

  it('unlocks only with a reason, keeps the reason, and allows edits again', async () => {
    const { hdfc } = await lockedScenario();
    const noReason = await api<Err>('POST', `/months/${LAST}/unlock`, { reason: ' ' });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error).toMatchObject({
      field: 'reason',
      message: 'Give a reason for unlocking',
    });

    const unlocked = await api<Detail>('POST', `/months/${LAST}/unlock`, {
      reason: 'Forgot a cash spend',
    });
    expect(unlocked.body).toMatchObject({ status: 'open', lockedAt: null });
    expect(unlocked.body.unlockLog).toEqual([
      { at: expect.any(String), reason: 'Forgot a cash spend' },
    ]);
    const create = await createTxn({
      type: 'expense',
      accountId: hdfc.id,
      amount: 1_00,
      categoryId: food(),
      date: `${LAST}-15`,
    });
    expect(create.status).toBe(201);
    expect((await api<Err>('POST', `/months/${LAST}/unlock`, { reason: 'again' })).status).toBe(
      409,
    );
  });
});

describe('month-end rates', () => {
  async function aedScenario() {
    const mashreq = await createAccount({
      name: 'Mashreq',
      currency: 'AED',
      openingBalance: 10_000_00,
      openingDate: `${PREV}-01`,
    });
    return mashreq;
  }

  it("fetches the rate for the month's last day and an opening rate for the previous one", async () => {
    const spy = stubRates({ jsdelivr: { date: LAST_END, usd: { inr: 85.5, aed: 3.6725 } } });
    await aedScenario();
    const d = await detail();
    expect(d.rates).toEqual([
      {
        currency: 'AED',
        closingRate: AED_INR,
        closingSource: 'fetched',
        closingRateDate: LAST_END,
        openingRate: AED_INR,
        openingFrom: 'this',
      },
    ]);
    const urls = spy.mock.calls.map(([u]) => String(u instanceof Request ? u.url : u));
    expect(urls).toContain(
      `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${LAST_END}/v1/currencies/usd.json`,
    );
    expect(urls.some((u) => u.includes(`@${lastDayOfMonth(PREV)}/`))).toBe(true);
    // Stored: a second read fetches nothing.
    spy.mockClear();
    await detail();
    expect(spy).not.toHaveBeenCalled();
    expect(d.tally.accounts[0]!.openingBase).toBe(232_811_44);
  });

  it("uses the latest stored rate for the current month's draft, without fetching (v0.41)", async () => {
    const spy = stubRates({});
    await env.DB.prepare(
      "INSERT INTO fx_rates (id, currency, rate_scaled, rate_date, source, created_at, updated_at) VALUES ('0194f000-0000-7000-8000-00000000aaa1','INR',855000000000,'2026-12-01','jsdelivr','x','x'), ('0194f000-0000-7000-8000-00000000aaa2','AED',36725000000,'2026-12-01','peg','x','x')",
    ).run();
    await aedScenario();
    const d = await detail(CURRENT);
    expect(d.rates[0]).toMatchObject({ closingRate: AED_INR, closingSource: 'latest' });
    const urls = spy.mock.calls.map(([u]) => String(u instanceof Request ? u.url : u));
    expect(urls.some((u) => u.includes(`@${lastDayOfMonth(CURRENT)}/`))).toBe(false);
    // Nothing is stored for a month that hasn't ended.
    const stored = await env.DB.prepare('SELECT COUNT(*) AS n FROM month_rates WHERE month = ?')
      .bind(CURRENT)
      .first<{ n: number }>();
    expect(stored!.n).toBe(0);
  });

  it('falls back to the latest stored rate when no source answers', async () => {
    stubRates({});
    await env.DB.prepare(
      "INSERT INTO fx_rates (id, currency, rate_scaled, rate_date, source, created_at, updated_at) VALUES ('0194f000-0000-7000-8000-00000000aaa1','INR',855000000000,'2026-12-01','jsdelivr','x','x'), ('0194f000-0000-7000-8000-00000000aaa2','AED',36725000000,'2026-12-01','peg','x','x')",
    ).run();
    await aedScenario();
    const d = await detail();
    expect(d.rates[0]).toMatchObject({ closingRate: AED_INR, closingSource: 'latest' });
  });

  it('asks for the rate when there is none, and takes the owner’s rate', async () => {
    stubRates({});
    const mashreq = await aedScenario();
    await putSnapshots([{ accountId: mashreq.id, balance: 10_000_00 }]);
    const d = await detail();
    expect(d.tally.missingRates).toEqual(['AED']);
    expect(d.lockBlockers).toContain('Enter the month-end rate for AED.');

    const saved = await api<Detail>('PUT', `/months/${LAST}/rates`, {
      rates: [{ currency: 'AED', closingRate: 233_000_000_000, openingRate: 230_000_000_000 }],
    });
    expect(saved.status).toBe(200);
    expect(saved.body.rates[0]).toMatchObject({
      closingRate: 233_000_000_000,
      closingSource: 'owner',
      openingRate: 230_000_000_000,
    });
    // AED 10,000 held: 230,000 → 233,000 is a ₹3,000 FX gain, not income.
    expect(saved.body.tally.totals).toMatchObject({ fxEffect: 3_000_00, unaccountedSpend: 0 });
    expect(saved.body.canLock).toBe(true);
  });

  it('values an AED gap at the month-end rate', async () => {
    stubRates({});
    const mashreq = await aedScenario();
    await api('PUT', `/months/${LAST}/rates`, {
      rates: [{ currency: 'AED', closingRate: 230_000_000_000, openingRate: 230_000_000_000 }],
    });
    await putSnapshots([{ accountId: mashreq.id, balance: 9_900_00 }]);
    const adj = await api<Transaction>('POST', `/months/${LAST}/adjustments`, {
      accountId: mashreq.id,
    });
    expect(adj.body).toMatchObject({
      amount: 100_00,
      currency: 'AED',
      baseRate: 230_000_000_000,
      baseAmount: 2_300_00,
    });
  });

  it('blocks locking while a foreign transaction has no base amount', async () => {
    const mashreq = await aedScenario();
    const t = await createTxn({
      type: 'expense',
      accountId: mashreq.id,
      amount: 100_00,
      categoryId: food(),
      date: `${LAST}-05`,
    });
    await env.DB.prepare('UPDATE transactions SET base_amount = NULL WHERE id = ?')
      .bind(t.body.id)
      .run();
    await putSnapshots([{ accountId: mashreq.id, balance: 9_900_00 }]);
    const d = await detail();
    expect(d.tally.unconvertedCount).toBe(1);
    expect(d.canLock).toBe(false);
  });
});

describe('an other account opened this month (SPEC v0.41)', () => {
  it('adds its opening value to the previous Asset Value, so it is no market gain', async () => {
    const hdfc = await hdfcScenario();
    await putSnapshots([{ accountId: hdfc.id, balance: 98_000_00 }]);
    expect((await lock()).status).toBe(200);
    await createAccount({
      name: 'Gold',
      type: 'other',
      openingBalance: 40_000_00,
      openingDate: `${CURRENT}-01`,
    });
    const d = await detail(CURRENT);
    expect(d.tally.legacy).toMatchObject({ assetValue: 40_000_00, marketGain: 0 });
    expect(d.tally.totals.netInvestedOther).toBe(0);
  });
});
