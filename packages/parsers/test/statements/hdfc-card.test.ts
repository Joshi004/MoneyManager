import { describe, expect, it } from 'vitest';
import { cardDetails } from '../../src/statements/hdfc-card';
import { hdfcCardGrid, type BuildCard, type Grid } from './build';
import { changed, failBoth, parseBoth, rowOf } from './helpers';

const statement: BuildCard = {
  to: '2026-12-20',
  opening: -1_234_567,
  rows: [
    { date: '2026-12-02', time: '14:05', amount: -45_010, text: 'TESTCAFE*Order TESTCITY' },
    // Not in date order, and two equal spends on one day.
    { date: '2026-11-25', time: '09:30', amount: -20_000, text: 'TEST STORE TESTCITY' },
    { date: '2026-11-25', time: '09:30', amount: -20_000, text: 'TEST STORE TESTCITY' },
    {
      date: '2026-12-05',
      amount: 1_234_567,
      text: 'CREDIT CARD PAYMENT Net Banking (Ref# 00000000001205000000001)',
    },
    { date: '2026-12-06', time: '20:15', amount: 10_005, text: 'Test Payments Pvt TESTCITY' },
    { date: '2026-12-07', amount: 1_020, text: 'PETRO SURCHARGE WAIVER ' },
    { date: '2026-12-08', time: '11:00', amount: -99_936, text: 'TESTAPP LONDON', foreign: true },
    {
      date: '2026-12-08',
      amount: -360,
      text: 'IGST-VPS0000000000001- RATE 18.0 -29 (Ref# TT000000000000000000001)',
      foreign: true,
    },
  ],
};
const grid = hdfcCardGrid(statement);
const first = rowOf(grid, 'Transaction type') + 1;
const summary = rowOf(grid, 'Opening Bal') + 1;

describe('HDFC credit card statement', () => {
  it('reads the card, with debt below zero and credits above it', async () => {
    const s = await parseBoth(grid);
    expect(s).toMatchObject({
      parserId: 'hdfc-card',
      institution: 'hdfc',
      kind: 'card',
      currency: 'INR',
      digits: '4321',
      // Only the statement date is printed: the period starts the day after last month's.
      from: '2026-11-21',
      to: '2026-12-20',
      opening: -1_234_567,
      asOf: null,
      check: 'full',
    });
    // The file's order is kept.
    expect(s.rows.map((r) => [r.date, r.time, r.amount])).toEqual([
      ['2026-12-02', '14:05', -45_010],
      ['2026-11-25', '09:30', -20_000],
      ['2026-11-25', '09:30', -20_000],
      // 00:00 means that no time is known.
      ['2026-12-05', null, 1_234_567],
      ['2026-12-06', '20:15', 10_005],
      ['2026-12-07', null, 1_020],
      ['2026-12-08', '11:00', -99_936],
      ['2026-12-08', null, -360],
    ]);
    expect(s.rows.every((r) => r.balance === null && r.valueDate === null)).toBe(true);
  });

  it('the closing balance is exact although the total due is rounded', async () => {
    const s = await parseBoth(grid);
    expect(s.closing).toBe(-174_281);
    expect(grid[summary - 1]![20]).toBe('1,743.00');
    // The next statement opens with the exact figure.
    const next = await parseBoth(hdfcCardGrid({ to: '2027-01-20', opening: s.closing, rows: [] }));
    expect(next.opening).toBe(s.closing);
  });

  it('two equal rows have two fingerprints, the same in .xls and .xlsx', async () => {
    const { rows } = await parseBoth(grid);
    expect(rows.slice(1, 3).map((r) => r.key)).toEqual([
      '2026-11-25|-20000|09:30|test store testcity|1',
      '2026-11-25|-20000|09:30|test store testcity|2',
    ]);
    expect(rows[3]!.key).toBe('2026-12-05|1234567||1205000000001|1');
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it('the tables of points and tax after the rows are not rows', async () => {
    expect((await parseBoth(grid)).rows).toHaveLength(8);
  });

  it('finance charges without a row become one on the statement date', async () => {
    const s = await parseBoth(hdfcCardGrid({ ...statement, finance: 5_050 }));
    expect(s.rows).toHaveLength(9);
    expect(s.rows[8]).toMatchObject({
      date: '2026-12-20',
      amount: -5_050,
      description: 'Finance charges',
      hint: 'fees',
      key: '2026-12-20|-5050||finance charges|1',
    });
    expect(s.closing).toBe(-179_331);
  });

  it('finance charges that have a row are not added again', async () => {
    const withRow = hdfcCardGrid({
      ...statement,
      rows: [...statement.rows, { date: '2026-12-19', amount: -5_050, text: 'FINANCE CHARGES' }],
    });
    // The bank counts them under Finance Charges, not under Purchases.
    const printed = changed(changed(withRow, summary, 10, '1,853.06'), summary, 15, '50.50');
    const s = await parseBoth(printed);
    expect(s.rows).toHaveLength(9);
    expect(s.closing).toBe(-179_331);
  });

  it('a card in credit is above zero', async () => {
    const paid: BuildCard = {
      to: '2026-12-20',
      opening: 5_000,
      rows: [{ date: '2026-12-01', time: '10:00', amount: -2_000, text: 'TEST STORE' }],
    };
    const s = await parseBoth(hdfcCardGrid(paid));
    expect([s.opening, s.closing]).toEqual([5_000, 3_000]);
    const cr = changed(hdfcCardGrid(paid), summary, 0, '50.00 Cr');
    expect((await parseBoth(cr)).opening).toBe(5_000);
  });

  it.each([
    ['2026-03-31', '2026-03-01'],
    ['2026-01-20', '2025-12-21'],
    ['2026-03-30', '2026-03-01'],
    ['2026-07-31', '2026-07-01'],
  ])('a statement of %s starts on %s', async (to, from) => {
    expect((await parseBoth(hdfcCardGrid({ to, opening: 0, rows: [] }))).from).toBe(from);
  });

  describe('refuses, naming the row or the total', () => {
    it('a changed purchase, a changed credit, a missing row', async () => {
      const purchase = await failBoth(changed(grid, first, 20, '450.11'));
      expect([purchase.code, purchase.message]).toEqual([
        'self_check',
        "The HDFC credit card statement doesn't add up: its total of purchases doesn't match its rows. Nothing was imported.",
      ]);
      expect((await failBoth(changed(grid, first + 4, 20, '100.06'))).message).toMatch(/credits/);
      const without = grid.filter((_, i) => i !== first);
      expect((await failBoth(without)).message).toMatch(/total of purchases/);
    });
    it('a credit read as a debit', async () => {
      expect((await failBoth(changed(grid, first + 4, 23, null))).code).toBe('self_check');
    });
    it('a total due more than a rupee away, and not one within it', async () => {
      expect((await failBoth(changed(grid, summary, 20, '1,745.00'))).message).toMatch(/total due/);
      expect((await parseBoth(changed(grid, summary, 20, '1,742.00'))).closing).toBe(-174_281);
    });
    it('a wrong opening balance', async () => {
      expect((await failBoth(changed(grid, summary, 0, '12,300.00'))).code).toBe('self_check');
    });
    it('a date after the statement date', async () => {
      const e = await failBoth(changed(grid, first, 9, '21/12/2026 / 10:00'));
      expect([e.code, e.row]).toEqual(['self_check', first]);
    });
    it('an unreadable date, time, amount or side', async () => {
      const cells: [number, Grid[0][0]][] = [
        [9, '31/02/2026 / 10:00'],
        [9, '02/12/2026 / 25:00'],
        [9, null],
        [20, '4.50,10'],
        [20, null],
        [20, '-450.10'],
        [23, 'Refund'],
      ];
      for (const [column, cell] of cells) {
        const e = await failBoth(changed(grid, first, column, cell));
        expect([e.code, e.row]).toEqual(['unreadable', first]);
      }
    });
  });
});

describe('what a card description says', () => {
  const read = (text: string, credit = false, foreign = false) =>
    cardDetails(text, credit, foreign);

  it('payments, waiver, cashback and refunds', () => {
    expect(read('CREDIT CARD PAYMENT Net Banking (Ref# 1205000000001)', true)).toMatchObject({
      hint: 'card_payment',
      merchant: null,
      refs: ['1205000000001'],
    });
    expect(read('PETRO SURCHARGE WAIVER', true).hint).toBe('fuel_waiver');
    expect(read('TEST CASHBACK OFFER', true).hint).toBe('cashback');
    // A shop with "Payments" in its name is a refund, not a payment of the bill.
    expect(read('Test Payments Pvt TESTCITY', true)).toMatchObject({
      hint: 'refund',
      merchant: 'Test Payments Pvt TESTCITY',
    });
  });
  it('fees and tax, also with a word broken by the bank', () => {
    expect(read('IGST-VPS0000000000001- RATE 18.0 -29 (Ref# TT01)').hint).toBe('fees');
    expect(read('CONSOLIDATED FCY MARKU P FEE').hint).toBe('fees');
    expect(read('TEST COFFEE TESTCITY')).toMatchObject({
      hint: null,
      merchant: 'TEST COFFEE TESTCITY',
    });
  });
  it('a foreign spend keeps what the shop charged, where it is printed', () => {
    expect(read('TESTAPP LONDON GBP 12.50', false, true).original).toEqual({
      amount: 1250,
      currency: 'GBP',
    });
    expect(read('TESTAPP LONDON', false, true).original).toBeNull();
    expect(read('TEST STORE GBP 12.50').original).toBeNull();
  });
});
