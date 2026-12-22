import type { MonthDetail, MonthListItem } from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, categoryId, createAccount, createTxn } from './helpers';

// Synthetic data only: imported months (SPEC §6.5) inserted the way the history import writes
// them. 2019-03 was skipped by the sheet and is combined into 2019-04.
type Err = { error?: { code: string; message: string } };
type Detail = MonthDetail & Err;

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

async function importedClose(month: string, over: Record<string, unknown> = {}) {
  const now = '2026-12-18T00:00:00.000Z';
  const row: Record<string, unknown> = {
    id: `close-${month}`,
    month,
    status: 'locked',
    kind: 'snapshot_only',
    total_cash: 100_000_00,
    income: 51_000_00,
    counted_expense: 3_000_00,
    net_invested: 10_000_00,
    fx_effect: 0,
    unaccounted_spend: 500_00,
    legacy_total_cash: 100_000_00,
    total_reduction: 13_500_00,
    deficit: -500_00,
    asset_value: 200_000_00,
    fixed_income: 50_000_00,
    other_income: 1_000_00,
    invested: 10_000_00,
    extracted: 1_000_00,
    sheet_counted_expense: 2_000_00,
    market_gain: 2_500_00,
    combined_into: null,
    notes: 'From the sheet',
    locked_at: now,
    unlock_log_json: '[]',
    import_batch_id: 'batch-1',
    created_at: now,
    updated_at: now,
    ...over,
  };
  const cols = Object.keys(row);
  await env.DB.prepare(
    `INSERT INTO month_closes (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
  )
    .bind(...Object.values(row))
    .run();
}

/** Two accounts, spending in both months (one in a hidden "Imported expenses" ledger), closes. */
async function scenario() {
  const bank = await createAccount({ name: 'Bank', openingBalance: 0, openingDate: '2019-01-01' });
  const ledger = await createAccount({
    name: 'Imported expenses',
    type: 'other',
    openingBalance: 0,
    openingDate: '2019-01-01',
  });
  await env.DB.prepare('UPDATE accounts SET hide_balance = 1 WHERE id = ?').bind(ledger.id).run();
  const spend = (accountId: string, date: string, amount: number, name: string) =>
    createTxn({ type: 'expense', accountId, amount, categoryId: categoryId(name), date });
  await spend(ledger.id, '2019-03-20', 700_00, 'Food');
  await spend(ledger.id, '2019-04-05', 1_300_00, 'Food');
  await spend(bank.id, '2019-04-30', 1_000_00, 'Gifts & donations');
  await env.DB.prepare(
    `INSERT INTO account_snapshots (id, month, account_id, balance, source, created_at, updated_at)
     VALUES ('s1', '2019-04', ?, 100000000, 'import', 'n', 'n')`,
  )
    .bind(bank.id)
    .run();
  await importedClose('2019-03', {
    total_cash: null,
    income: null,
    counted_expense: null,
    net_invested: null,
    fx_effect: null,
    unaccounted_spend: null,
    legacy_total_cash: null,
    total_reduction: null,
    deficit: null,
    asset_value: null,
    fixed_income: null,
    other_income: null,
    invested: null,
    extracted: null,
    sheet_counted_expense: null,
    market_gain: null,
    combined_into: '2019-04',
    notes: null,
  });
  await importedClose('2019-04');
  return { bank, ledger };
}

describe('imported months', () => {
  it('serve the sheet’s figures and a live breakdown over all accounts', async () => {
    await scenario();
    const d = (await api<Detail>('GET', '/months/2019-04')).body;
    expect(d.status).toBe('locked');
    expect(d.kind).toBe('snapshot_only');
    expect(d.tally).toBeNull();
    expect(d.canLock).toBe(false);
    expect(d.notes).toBe('From the sheet');
    const v = d.imported!;
    expect(v.figures).toMatchObject({
      totalCash: 100_000_00,
      deficit: -500_00,
      unaccountedSpend: 500_00,
      cashAssetEq: 300_000_00,
      marketGain: 2_500_00,
      sheetCountedExpense: 2_000_00,
      extracted: 1_000_00,
    });
    expect(v.combinedFrom).toEqual(['2019-03']);
    expect(v.snapshots).toEqual([
      expect.objectContaining({ name: 'Bank', balance: 1_000_000_00, baseBalance: 1_000_000_00 }),
    ]);
    // March's spending is part of April's figures: the breakdown adds up to Counted Expense.
    expect(v.spendingByCategory.map((c) => [c.name, c.amount])).toEqual([
      ['Food', 2_000_00],
      ['Gifts & donations', 1_000_00],
    ]);
    expect(v.spending).toBe(v.figures!.countedExpense);
  });

  it('a combined month points at the month it’s part of', async () => {
    await scenario();
    const d = (await api<Detail>('GET', '/months/2019-03')).body;
    expect(d.imported).toMatchObject({ combinedInto: '2019-04', figures: null });
    const list = (await api<MonthListItem[]>('GET', '/months')).body;
    const byMonth = new Map(list.map((m) => [m.month, m]));
    expect(byMonth.get('2019-03')).toMatchObject({
      kind: 'snapshot_only',
      combinedInto: '2019-04',
      headline: null,
    });
    expect(byMonth.get('2019-04')).toMatchObject({
      status: 'locked',
      kind: 'snapshot_only',
      headline: {
        totalCash: 100_000_00,
        countedExpense: 3_000_00,
        unaccountedSpend: 500_00,
        // SPEC v0.41: the sheet has no FX figure (0 by convention); Passive Income is the market.
        fxEffect: 0,
        assetValue: 200_000_00,
        marketGain: 2_500_00,
        cashAssetEq: 300_000_00,
      },
    });
  });

  it('unlock and lock again keep the sheet’s figures; edits are allowed in between', async () => {
    const { bank } = await scenario();
    const blocked = await createTxn({
      type: 'expense',
      accountId: bank.id,
      amount: 100_00,
      categoryId: categoryId('Food'),
      date: '2019-04-15',
    });
    expect(blocked.status).toBe(409);

    const unlocked = await api<Detail>('POST', '/months/2019-04/unlock', { reason: 'Fix a note' });
    expect(unlocked.status).toBe(200);
    expect(unlocked.body.status).toBe('open');
    expect(unlocked.body.canLock).toBe(true);
    expect(unlocked.body.imported!.figures!.deficit).toBe(-500_00);
    const list = (await api<MonthListItem[]>('GET', '/months')).body;
    expect(list.find((m) => m.month === '2019-04')!.headline!.unaccountedSpend).toBe(500_00);

    const added = await createTxn({
      type: 'expense',
      accountId: bank.id,
      amount: 100_00,
      categoryId: categoryId('Food'),
      date: '2019-04-15',
    });
    expect(added.status).toBe(201);

    const locked = await api<Detail>('POST', '/months/2019-04/lock', {});
    expect(locked.status).toBe(200);
    expect(locked.body.status).toBe('locked');
    expect(locked.body.notes).toBe('From the sheet');
    expect(locked.body.unlockLog.map((u) => u.reason)).toEqual(['Fix a note']);
    // The figures are the sheet's; the breakdown is live and shows the new expense.
    expect(locked.body.imported!.figures!.countedExpense).toBe(3_000_00);
    expect(locked.body.imported!.spending).toBe(3_100_00);
    const row = await env.DB.prepare(
      "SELECT figures_json, deficit, total_cash FROM month_closes WHERE month = '2019-04'",
    ).first();
    expect(row).toEqual({ figures_json: null, deficit: -500_00, total_cash: 100_000_00 });
  });

  it('the first live month starts from the last imported month’s Total Cash and Asset Value', async () => {
    await scenario();
    // May has no close: its live legacy figures take April's as "previous".
    const d = (await api<MonthDetail>('GET', '/months/2019-05')).body;
    expect(d.imported).toBeNull();
    expect(d.tally!.legacy.previousTotalCash).toBe(100_000_00);
  });

  it('don’t block opening-balance or opening-date changes; a month locked in the app still does (v0.43)', async () => {
    const { bank } = await scenario();
    const before = await api<Detail>('GET', '/months/2019-04');
    const changed = await api<Err>('PATCH', `/accounts/${bank.id}`, {
      openingBalance: 50_000_00,
      openingDate: '2019-02-01',
    });
    expect(changed.status).toBe(200);
    expect(await api<Detail>('GET', '/months/2019-04')).toEqual(before);

    // A month locked after a close in the app keeps blocking it.
    await importedClose('2019-06', { id: 'close-live', kind: 'full', import_batch_id: null });
    const blocked = await api<Err>('PATCH', `/accounts/${bank.id}`, { openingBalance: 60_000_00 });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error?.message).toBe(
      'June 2019 is locked, and this change would alter it. Unlock it first.',
    );
  });
});
