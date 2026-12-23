/** Matching a statement to the ledger and the Inbox (SPEC §6.8), on invented data. */
import { transactionEffect } from '@mm/core';
import { describe, expect, it } from 'vitest';
import {
  ledgerWindow,
  linesWindow,
  matchStatementAccount,
  matchesToSend,
  reconcile,
  type ReconcileInput,
  type StatementRow,
} from '../../src/statements/index';
import {
  ACCOUNTS,
  BIZ,
  CARD,
  HDFC,
  MONTHS,
  NEO,
  SBI,
  account,
  categoryId,
  input,
  item,
  line,
  row,
  statement,
  txn,
} from './matching';

const run = (rows: StatementRow[], over: Partial<ReconcileInput> = {}) =>
  reconcile(input(statement(rows), over));
const states = (rows: StatementRow[], over: Partial<ReconcileInput> = {}) =>
  run(rows, over).rows.map((r) => r.state);

describe('the statement account', () => {
  const of = (over: object) => ({
    institution: 'hdfc' as const,
    kind: 'bank' as const,
    currency: 'INR',
    digits: '1111',
    ...over,
  });

  it('fits by digits, bank, kind and currency', () => {
    expect(matchStatementAccount(of({}), ACCOUNTS)).toEqual({
      accountId: 'hdfc',
      candidates: ['hdfc', 'sbi'],
    });
    expect(matchStatementAccount(of({ kind: 'card', digits: '2323' }), ACCOUNTS)).toEqual({
      accountId: 'card',
      candidates: ['card'],
    });
  });

  it.each([{ digits: '9999' }, { institution: 'sbi' as const }, { currency: 'AED' }])(
    'offers a choice when %o does not fit',
    (over) => {
      const found = matchStatementAccount(of(over), ACCOUNTS);
      expect(found.accountId).toBeNull();
      expect(found.candidates).toEqual('currency' in over ? ['biz', 'neo'] : ['hdfc', 'sbi']);
    },
  );

  it('prefers an active account, and still finds a closed one', () => {
    const old = account({ ...HDFC, id: 'old', status: 'closed' });
    expect(matchStatementAccount(of({}), [old, HDFC]).accountId).toBe('hdfc');
    expect(matchStatementAccount(of({}), [old, SBI])).toEqual({
      accountId: 'old',
      candidates: ['old', 'sbi'],
    });
    expect(matchStatementAccount(of({}), [HDFC, { ...HDFC, id: 'two' }]).accountId).toBeNull();
  });
});

describe('the days to load', () => {
  it('reach 10 days around the period, from the first month that is not imported', () => {
    expect(ledgerWindow({ from: '2026-12-15', to: '2026-12-23' }, MONTHS)).toEqual({
      from: '2026-12-05',
      to: '2027-01-02',
    });
    expect(ledgerWindow({ from: '2026-11-23', to: '2026-12-23' }, MONTHS)?.from).toBe('2026-12-01');
    expect(ledgerWindow({ from: '2026-12-05', to: '2026-12-23' }, MONTHS)?.from).toBe('2026-12-01');
    expect(ledgerWindow({ from: '2026-10-01', to: '2026-11-30' }, MONTHS)).toBeNull();
  });

  it('reach 20 days around it for stored lines', () => {
    expect(linesWindow({ from: '2026-12-21', to: '2026-12-23' })).toEqual({
      from: '2026-12-01',
      to: '2027-01-12',
    });
  });
});

describe('tiers', () => {
  it('matches a zero-padded reference up to 10 days apart, with the same effect only', () => {
    const rows = [row('2026-12-15', -500, { refs: ['612345678901'] })];
    const t = (date: string, amount: number) => txn(date, amount, { refNo: '0000612345678901' });
    expect(run(rows, { ledger: [t('2026-12-05', 500)] }).rows[0]).toMatchObject({
      state: 'matched',
      by: 'reference',
    });
    expect(states(rows, { ledger: [t('2026-12-04', 500)] })).toEqual(['new']);
    expect(states(rows, { ledger: [t('2026-12-15', 501)] })).toEqual(['new']);
  });

  it('matches the effect within 2 days of any of the row’s dates', () => {
    const rows = [row('2026-12-15', -500, { purchaseDate: '2026-12-12' })];
    const at = (date: string) => states(rows, { ledger: [txn(date, 500)] })[0];
    expect(at('2026-12-10')).toBe('matched');
    expect(at('2026-12-17')).toBe('matched');
    expect(at('2026-12-09')).toBe('possible');
    expect(at('2026-12-22')).toBe('possible');
    expect(at('2026-12-23')).toBe('new');
  });

  it('never matches the other direction, adjustments, or pending and deleted transactions', () => {
    const ledger = [
      txn('2026-12-15', 500, { type: 'income' }),
      txn('2026-12-15', 500, { isAdjustment: true }),
      txn('2026-12-15', 500, { status: 'pending' }),
      txn('2026-12-15', 500, { deletedAt: '2026-12-16T00:00:00.000Z' }),
    ];
    const got = run([row('2026-12-15', -500)], { ledger });
    expect(got.rows[0]!.state).toBe('new');
    expect(got.appOnly.map((t) => t.transactionId)).toEqual([ledger[0]!.id]);
  });

  it('two equal purchases: one recorded gives one matched and one new, two give none', () => {
    const rows = [
      row('2026-12-15', -500, { merchant: 'BLUE CUP' }),
      row('2026-12-15', -500, { merchant: 'GREEN LEAF' }),
    ];
    const one = txn('2026-12-15', 500, { merchant: 'Green Leaf' });
    expect(states(rows, { ledger: [one] })).toEqual(['new', 'matched']);
    expect(states(rows, { ledger: [one, txn('2026-12-16', 500)] })).toEqual(['matched', 'matched']);
  });

  it('pairs as many rows as possible, and keeps the closest pairs', () => {
    // The first row can only use the 13th, which the second is closer to.
    const rows = [row('2026-12-11', -500), row('2026-12-13', -500)];
    const ledger = [txn('2026-12-13', 500), txn('2026-12-15', 500)];
    expect(run(rows, { ledger }).rows.map((r) => 'transactionId' in r && r.transactionId)).toEqual([
      ledger[0]!.id,
      ledger[1]!.id,
    ]);
    expect(states(rows, { ledger: [ledger[0]!] })).toEqual(['new', 'matched']);
  });

  it('matches a transfer recorded from the other account, also between currencies', () => {
    const into = txn('2026-12-15', 1000, {
      type: 'transfer',
      accountId: 'neo',
      counterAccountId: 'hdfc',
      currency: 'AED',
      counterAmount: 22950,
    });
    expect(states([row('2026-12-15', 22950)], { ledger: [into] })).toEqual(['matched']);
    // The bank converted at another rate: this account's side is corrected.
    expect(run([row('2026-12-15', 23000)], { ledger: [into] }).rows[0]).toMatchObject({
      state: 'estimate',
      appAmount: 22950,
      patch: { counterAmount: 23000 },
    });
  });

  it('offers the bank’s amount for an estimate within 6 %, not beyond', () => {
    const t = txn('2026-12-14', 9400, {
      amountIsEstimate: true,
      originalAmount: 100,
      originalCurrency: 'USD',
    });
    expect(run([row('2026-12-15', -10000)], { ledger: [t] }).rows[0]).toMatchObject({
      state: 'estimate',
      transactionId: t.id,
      appAmount: -9400,
      patch: { amount: 10000, amountIsEstimate: false },
    });
    expect(states([row('2026-12-15', -10001)], { ledger: [t] })).toEqual(['new']);
    expect(states([row('2026-12-15', -9500)], { ledger: [txn('2026-12-15', 9400)] })).toEqual([
      'new',
    ]);
  });

  it('lists what is only in the app, newest first, and what may post later', () => {
    const ledger = [
      txn('2026-12-05', 100),
      txn('2026-12-20', 200),
      txn('2026-12-19', 300),
      txn('2026-12-24', 400),
    ];
    expect(run([row('2026-12-15', -999)], { ledger }).appOnly).toEqual([
      { transactionId: ledger[1]!.id, date: '2026-12-20', effect: -200, mayPostLater: true },
      { transactionId: ledger[2]!.id, date: '2026-12-19', effect: -300, mayPostLater: false },
      { transactionId: ledger[0]!.id, date: '2026-12-05', effect: -100, mayPostLater: false },
    ]);
  });
});

describe('references that prove two different payments', () => {
  const day = '2026-12-15';
  const upi = ['612345678901', '612345678902'] as const;
  const at = (refs: string[], refNo: string, date = day) =>
    states([row(day, -500, { refs })], { ledger: [txn(date, 500, { refNo })] })[0];

  it('a missing payment is shown as possible, not hidden by an equal one', () => {
    const other = txn(day, 500, { refNo: `0000${upi[1]}` });
    const got = run([row(day, -500, { refs: [upi[0]] })], { ledger: [other] });
    expect(got.rows[0]).toMatchObject({ state: 'possible', transactionId: other.id });
    expect(matchesToSend(got.rows)).toEqual([]);
    expect(at(['HDFCN5202612'], 'HDFCN5202613')).toBe('possible');
    expect(at([upi[0]], upi[1], '2026-12-10')).toBe('possible');
  });

  it('references of another kind prove nothing, and one that agrees settles it', () => {
    expect(at([upi[0]], '61234567')).toBe('matched');
    expect(at([upi[0]], 'HDFCN5202612')).toBe('matched');
    expect(at(['SBIN52026121'], 'HDFC52026121')).toBe('matched');
    expect(at(['12AB34567890'], '12CD34567890')).toBe('matched');
    expect(at([upi[0], upi[1]], upi[1])).toBe('matched');
    expect(at([], upi[1])).toBe('matched');
  });

  it('a pair without a conflict goes first, even further away', () => {
    const rows = [row(day, -500, { refs: [upi[0]] }), row('2026-12-17', -500)];
    const other = txn(day, 500, { refNo: upi[1] });
    expect(states(rows, { ledger: [other] })).toEqual(['new', 'matched']);
    const plain = txn('2026-12-19', 500);
    const got = run([rows[0]!], { ledger: [other, plain] });
    expect(got.rows[0]).toMatchObject({ state: 'possible', transactionId: plain.id });
  });

  it('an Inbox item with a conflict keeps waiting, and the row is offered by itself', () => {
    const rows = [row(day, -500, { refs: [upi[0]] })];
    const waiting = (refNo: string) => ({ inboxItems: [item(day, 500, { refNo })] });
    expect(states(rows, waiting(upi[1]))).toEqual(['new']);
    expect(states(rows, waiting('HDFCN5202612'))).toEqual(['inbox']);
  });
});

describe('stored lines', () => {
  const rows = [row('2026-12-15', -500)];
  const key = statement(rows).rows[0]!.key;

  it('a handled row is information, not sent again, even after its transaction was edited', () => {
    const t = txn('2026-12-01', 777);
    const got = run(rows, { ledger: [t], lines: [line(key, t.id)] });
    expect(got.rows[0]).toMatchObject({ state: 'matched', by: 'line', transactionId: t.id });
    expect(matchesToSend(got.rows)).toEqual([]);
    expect(states(rows, { lines: [line(key, t.id, false)] })).toEqual(['new']);
  });

  it('sends the rows matched now, each with exactly the bank’s amount', () => {
    const t = txn('2026-12-15', 500);
    const got = run(rows, { ledger: [t] });
    expect(matchesToSend(got.rows).map((r) => r.transactionId)).toEqual([t.id]);
    const estimate = txn('2026-12-15', 490, { amountIsEstimate: true });
    const off = run(rows, { ledger: [estimate] });
    expect(off.rows[0]!.state).toBe('estimate');
    expect(matchesToSend(off.rows)).toEqual([]);
  });

  it('a transaction linked to a row of another statement never stands for a row here', () => {
    const first = statement([row('2026-12-14', -500)]).rows[0]!;
    const t = txn('2026-12-14', 500, { refNo: 'REF12345678' });
    const same = statement([row('2026-12-15', -500, { refs: ['REF12345678'] })], {
      from: '2026-12-15',
    });
    const got = reconcile(input(same, { ledger: [t], lines: [line(first.key, t.id)] }));
    expect(got.rows[0]!.state).toBe('new');
    expect(got.appOnly).toEqual([]);
  });

  it('nor for a second equal row of the same statement', () => {
    const two = statement([row('2026-12-15', -500), row('2026-12-15', -500)]);
    const t = txn('2026-12-15', 500);
    const got = reconcile(input(two, { ledger: [t], lines: [line(two.rows[1]!.key, t.id)] }));
    expect(got.rows.map((r) => r.state)).toEqual(['new', 'matched']);
    expect(matchesToSend(got.rows)).toEqual([]);
  });

  it('a row stored under another fingerprint is still handled, and not sent', () => {
    const t = txn('2026-12-15', 500);
    const got = run(rows, { ledger: [t], lines: [line('2026-12-15|-500||older text|1', t.id)] });
    expect(got.rows[0]).toMatchObject({ state: 'matched', by: 'line', transactionId: t.id });
    expect(matchesToSend(got.rows)).toEqual([]);
  });

  it('a transaction the bank booked after the period is still only in the app', () => {
    const t = txn('2026-12-23', 500);
    const got = run([], { ledger: [t], lines: [line('2026-12-25|-500||text|1', t.id)] });
    expect(got.appOnly.map((x) => x.transactionId)).toEqual([t.id]);
  });
});

describe('the Inbox', () => {
  it('confirms the waiting item with its place and the bank’s reference', () => {
    const waiting = item('2026-12-14', 500, {
      merchant: 'Blue Cup',
      categoryId: categoryId('Food › Coffee & snacks'),
      latitude: 12.5,
      longitude: 77.5,
    });
    const rows = [row('2026-12-15', -500, { refs: ['REF12345678'], description: 'POS BLUE CUP' })];
    expect(run(rows, { inboxItems: [waiting] }).rows[0]).toMatchObject({
      state: 'inbox',
      itemKey: waiting.key,
      messageIds: waiting.messageIds,
      missing: [],
      draft: {
        type: 'expense',
        date: '2026-12-14',
        merchant: 'Blue Cup',
        note: 'POS BLUE CUP',
        refNo: 'REF12345678',
        categoryId: categoryId('Food › Coffee & snacks'),
      },
      place: {
        occurredAt: '2026-12-14T06:30:00.000Z',
        utcOffset: 330,
        latitude: 12.5,
        longitude: 77.5,
      },
    });
  });

  it('comes after the ledger, one item per row, and skips what is already recorded', () => {
    const rows = [row('2026-12-15', -500), row('2026-12-15', -500), row('2026-12-15', -500)];
    const inboxItems = [
      item('2026-12-15', 500),
      item('2026-12-15', 500, {}, { recordedAs: 'elsewhere' }),
      item('2026-12-15', 500, { type: 'income' }),
      item('2026-12-15', 500, { accountId: 'sbi' }),
    ];
    const got = states(rows, { ledger: [txn('2026-12-15', 500)], inboxItems });
    expect(got).toEqual(['matched', 'inbox', 'new']);
  });

  it('takes a message up to a week away, so that it does not record the payment again', () => {
    const rows = [row('2026-12-15', -500)];
    expect(states(rows, { inboxItems: [item('2026-12-09', 500)] })).toEqual(['inbox']);
    expect(states(rows, { inboxItems: [item('2026-12-07', 500)] })).toEqual(['new']);
  });

  it('takes a foreign message by what the shop charged, else by the shop', () => {
    const usd = item('2026-12-14', null, {
      originalAmount: 1000,
      originalCurrency: 'USD',
      merchant: 'Cloud Host',
    });
    const original = { amount: 1000, currency: 'USD' };
    const other = { amount: 1100, currency: 'USD' };
    const at = (over: Partial<StatementRow>) =>
      states([row('2026-12-15', -85000, over)], { inboxItems: [usd] })[0];
    expect(at({ original })).toBe('inbox');
    expect(at({ original: other, merchant: 'CLOUD HOST' })).toBe('new');
    expect(at({ merchant: 'CLOUD HOST LTD' })).toBe('inbox');
    expect(at({ merchant: 'BLUE CUP' })).toBe('new');
  });

  it('takes the other own account from the statement when the message does not name it', () => {
    const salary = item('2026-12-15', 9000, {
      type: 'income',
      accountId: 'neo',
      currency: 'AED',
      categoryId: categoryId('Salary'),
    });
    const got = reconcile(
      input(statement([row('2026-12-15', 9000, { counter: { digits: '4444' } })]), {
        account: NEO,
        inboxItems: [salary],
      }),
    ).rows[0];
    expect(got).toMatchObject({
      state: 'inbox',
      draft: { type: 'transfer', otherAccountId: 'biz', categoryId: null },
      missing: [],
    });
  });

  it('a trade needs its holding', () => {
    const got = run([row('2026-12-15', -500)], {
      inboxItems: [item('2026-12-15', 500, { type: 'investment', folioId: 'f1' })],
    }).rows[0];
    expect(got).toMatchObject({ state: 'inbox', missing: ['holding'] });
  });
});

describe('between own accounts', () => {
  const biz = (r: StatementRow, over: Partial<ReconcileInput> = {}) =>
    reconcile(input(statement([r]), { account: BIZ, ...over })).rows[0]!;
  const salary = row('2026-12-15', -9000, {
    counter: { digits: '5555', bank: 'mashreq' },
    refs: ['PAY00000123'],
  });

  it('one reference on both accounts matches by its own side only', () => {
    // Neo's half, seen on the Biz statement: the same reference, the opposite effect.
    const half = txn('2026-12-15', 9000, {
      type: 'income',
      accountId: 'neo',
      currency: 'AED',
      refNo: 'PAY00000123',
    });
    expect(biz(salary, { ledger: [half] }).state).toBe('other_side');
    expect(
      reconcile(
        input(statement([row('2026-12-15', 9000, { refs: ['PAY00000123'] })]), {
          account: NEO,
          ledger: [half],
        }),
      ).rows[0]!.state,
    ).toBe('matched');
  });

  it('salary recorded as income becomes a transfer, before the Inbox is asked', () => {
    const half = txn('2026-12-14', 9000, { type: 'income', accountId: 'neo', currency: 'AED' });
    const debit = item('2026-12-15', 9000, { accountId: 'biz', currency: 'AED' });
    const got = biz(salary, { ledger: [half], inboxItems: [debit] });
    expect(got).toMatchObject({
      state: 'other_side',
      transactionId: half.id,
      otherAccountId: 'neo',
      patch: {
        type: 'transfer',
        accountId: 'biz',
        counterAccountId: 'neo',
        amount: 9000,
        counterAmount: null,
        categoryId: null,
      },
    });
  });

  it('works from the receiving side, and between currencies only with the reference', () => {
    const half = txn('2026-12-15', 1000, {
      accountId: 'neo',
      currency: 'AED',
      refNo: 'WIRE1234567',
    });
    const wire = (refs: string[]) =>
      run([row('2026-12-16', 22950, { refs, counter: { digits: '5555' } })], { ledger: [half] })
        .rows[0]!;
    expect(wire(['WIRE1234567'])).toMatchObject({
      state: 'other_side',
      patch: {
        accountId: 'neo',
        counterAccountId: 'hdfc',
        amount: 1000,
        counterAmount: 22950,
      },
    });
    expect(wire([])).toMatchObject({ state: 'new', missing: ['otherAmount'] });
  });

  it('an equal amount on another own account that the row does not name stays new', () => {
    const half = txn('2026-12-15', 9000, { type: 'income', accountId: 'neo', currency: 'AED' });
    expect(biz(row('2026-12-15', -9000), { ledger: [half] }).state).toBe('new');
  });

  it('client payments are income and costs are expenses', () => {
    expect(biz(row('2026-12-15', 50000, { party: 'Client LLC' }))).toMatchObject({
      state: 'new',
      draft: { type: 'income' },
    });
    expect(biz(row('2026-12-15', -700, { party: 'Print Shop' }))).toMatchObject({
      state: 'new',
      draft: { type: 'expense' },
    });
  });
});

describe('closed months', () => {
  const nov = row('2026-11-28', -500);

  it('never offers a row in an imported month, locked or not, whatever is waiting', () => {
    for (const status of ['locked', 'open'] as const) {
      const got = run([nov], {
        months: [{ month: '2026-11', status, kind: 'snapshot_only' }],
        ledger: [txn('2026-11-28', 500)],
        inboxItems: [item('2026-11-28', 500)],
      });
      expect(got).toEqual({
        rows: [
          {
            state: 'closed',
            row: expect.objectContaining({ date: '2026-11-28' }),
            reason: 'imported',
            month: '2026-11',
            transactionId: null,
          },
        ],
        appOnly: [],
      });
    }
  });

  it('matches a locked live month for information only', () => {
    const months = [{ month: '2026-12', status: 'locked' as const, kind: 'full' as const }];
    const t = txn('2026-12-15', 500);
    const got = run([row('2026-12-15', -500), row('2026-12-16', -700)], {
      months,
      ledger: [t, txn('2026-12-18', 900)],
      inboxItems: [item('2026-12-16', 700)],
    });
    expect(got.rows).toMatchObject([
      { state: 'closed', reason: 'locked', transactionId: t.id },
      { state: 'closed', reason: 'locked', transactionId: null },
    ]);
    expect(got.appOnly).toEqual([]);
    expect(matchesToSend(got.rows)).toEqual([]);
  });

  it('leaves out rows from before the account starts', () => {
    const late = { ...HDFC, openingDate: '2026-12-10' };
    const got = run([row('2026-12-09', -500), row('2026-12-10', -500)], { account: late });
    expect(got.rows).toMatchObject([{ state: 'closed', reason: 'before_start' }, { state: 'new' }]);
  });

  it('dates a purchase made in a closed month by its booking', () => {
    const at = (date: string, purchaseDate: string) =>
      run([row(date, -500, { purchaseDate })], { account: CARD }).rows[0];
    expect(at('2026-12-02', '2026-11-29')).toMatchObject({ draft: { date: '2026-12-02' } });
    expect(at('2026-12-05', '2026-12-03')).toMatchObject({ draft: { date: '2026-12-03' } });
  });
});

it('every state keeps its row, in the statement’s order', () => {
  const rows = [row('2026-12-15', -500), row('2026-11-15', -500), row('2026-12-14', 700)];
  const t = txn('2026-12-14', 700, { type: 'refund' });
  const got = run(rows, { ledger: [t] });
  expect(got.rows.map((r) => [r.state, r.row.amount])).toEqual([
    ['new', -500],
    ['closed', -500],
    ['matched', 700],
  ]);
  expect(transactionEffect(t, 'hdfc')).toBe(700);
});
