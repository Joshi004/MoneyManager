import { describe, expect, it } from 'vitest';
import { hdfcDetails } from '../../src/statements/hdfc-bank';
import { HDFC_TITLES, hdfcBankGrid, type BuildStatement, type Grid } from './build';
import { changed, failBoth, parseBoth, rowOf } from './helpers';

const NEFT = 'NEFT DR-SBIN0001234-ASHA TESTER-TESTCITY - MUM-TESTH00000000001-NET BANKING SI -RENT';
const statement: BuildStatement = {
  from: '2026-12-01',
  to: '2026-12-22',
  opening: 10_000_050,
  rows: [
    {
      date: '2026-12-01',
      amount: -2_500_000,
      text: 'IB BILLPAY DR-HDFCXX-400000XXXXXX4321',
      ref: '1200000000000001',
    },
    { date: '2026-12-03', amount: -125_029, text: NEFT, ref: 'TESTH00000000001' },
    {
      date: '2026-12-03',
      amount: 7_500_010,
      text: 'NEFT CR-ZZZZ0000001-TEST CLIENT LLP-ASHA TESTER-ZZZZN00000000002',
      ref: 'ZZZZN00000000002',
      valueDate: '2026-12-02',
    },
    {
      date: '2026-12-20',
      amount: -45_000,
      text: 'UPI-TEST CAFE-TESTCAFE@OKTEST-ZZZZ0000002-412345678901-COFFEE',
      ref: '0000412345678901',
    },
  ],
};
const grid = hdfcBankGrid(statement);
const first = rowOf(grid, 'Date') + 2;

describe('HDFC bank statement', () => {
  it('reads the account, the period, the balances and every row', async () => {
    const s = await parseBoth(grid);
    expect(s).toMatchObject({
      parserId: 'hdfc-bank',
      parserVersion: 1,
      institution: 'hdfc',
      kind: 'bank',
      currency: 'INR',
      digits: '1234',
      from: '2026-12-01',
      // The printed end, not the day of download.
      to: '2026-12-22',
      opening: 10_000_050,
      closing: 14_830_031,
      asOf: null,
      check: 'full',
    });
    expect(s.rows.map((r) => [r.date, r.amount, r.balance])).toEqual([
      ['2026-12-01', -2_500_000, 7_500_050],
      ['2026-12-03', -125_029, 7_375_021],
      ['2026-12-03', 7_500_010, 14_875_031],
      ['2026-12-20', -45_000, 14_830_031],
    ]);
    expect(s.rows[2]).toMatchObject({
      valueDate: '2026-12-02',
      purchaseDate: null,
      time: null,
      description: statement.rows[2]!.text,
      refs: ['ZZZZN00000000002'],
      party: 'TEST CLIENT LLP',
      counter: null,
    });
    expect(s.rows[1]!.key).toBe('2026-12-03|-125029|7375021|TESTH00000000001|1');
    // The zeros that pad a UPI reference are gone, so it equals the one in the SMS.
    expect(s.rows[3]!.refs).toEqual(['412345678901']);
  });

  it('newest first gives the same statement', async () => {
    const rows = grid.slice(first - 1, first + 3).reverse();
    const newest: Grid = [...grid.slice(0, first - 1), ...rows, ...grid.slice(first + 3)];
    expect(await parseBoth(newest)).toEqual(await parseBoth(grid));
  });

  it('skips repeated page headers and joins narration on a following row', async () => {
    const paged: Grid = [
      ...grid.slice(0, first + 1),
      [null, 'FOR DECEMBER'],
      ['*'.repeat(8), '*'.repeat(34)],
      ['HDFC BANK Ltd.          Page No .:   2          Statement of accounts'],
      ['MS      ASHA TESTER', null, null, null, 'Address :1 TEST STREET'],
      ['*'.repeat(180)],
      HDFC_TITLES,
      ['*'.repeat(8), '*'.repeat(34)],
      ...grid.slice(first + 1),
    ];
    const s = await parseBoth(paged);
    expect(s.rows).toHaveLength(4);
    expect(s.rows[1]!.description).toBe(`${NEFT} FOR DECEMBER`);
    expect(s.rows[1]!.key).toBe('2026-12-03|-125029|7375021|TESTH00000000001|1');
  });

  it('accepts real date cells and amounts as text', async () => {
    let real = changed(grid, first, 0, { date: '2026-12-01' });
    real = changed(real, first, 3, { date: '2026-12-01' });
    real = changed(real, first, 4, '25,000.00');
    expect(await parseBoth(real)).toEqual(await parseBoth(grid));
  });

  it('an overdrawn balance is below zero', async () => {
    const s = await parseBoth(
      hdfcBankGrid({
        ...statement,
        opening: 1_000,
        rows: [{ date: '2026-12-02', amount: -5_000, text: 'CHQ PAID' }],
      }),
    );
    expect([s.opening, s.closing, s.rows[0]!.balance]).toEqual([1_000, -4_000, -4_000]);
  });

  it('a period without transactions keeps its balance', async () => {
    const s = await parseBoth(hdfcBankGrid({ ...statement, rows: [] }));
    expect([s.rows, s.opening, s.closing]).toEqual([[], 10_000_050, 10_000_050]);
  });

  describe('refuses, naming the row or the total', () => {
    it('a changed amount', async () => {
      const e = await failBoth(changed(grid, first + 1, 4, 1250.28));
      expect([e.code, e.row]).toEqual(['self_check', first + 1]);
      expect(e.message).toBe(
        `The HDFC bank statement doesn't add up at row ${first + 1}, so nothing was imported.`,
      );
    });
    it('a changed balance', async () => {
      const e = await failBoth(changed(grid, first + 1, 6, 1));
      expect([e.code, e.row]).toEqual(['self_check', first + 1]);
    });
    it('a changed amount when newest first', async () => {
      const rows = grid.slice(first - 1, first + 3).reverse();
      const newest: Grid = [...grid.slice(0, first - 1), ...rows, ...grid.slice(first + 3)];
      const e = await failBoth(changed(newest, first + 1, 5, 75_000));
      expect([e.code, e.row]).toEqual(['self_check', first + 1]);
    });
    it('an amount in the wrong column', async () => {
      const moved = changed(changed(grid, first + 3, 4, null), first + 3, 5, 450);
      const e = await failBoth(moved);
      expect([e.code, e.row]).toEqual(['self_check', first + 3]);
    });
    it.each([
      ['the first', 0, /opening balance/],
      ['a middle', 1, /at row/],
      ['the last', 3, /closing balance/],
    ])('%s row missing', async (_, index, message) => {
      const without = grid.filter((__, i) => i !== first - 1 + index);
      const e = await failBoth(without);
      expect([e.code, message.test(e.message)]).toEqual(['self_check', true]);
    });
    it.each([
      [0, /opening balance/],
      [4, /total of debits/],
      [5, /total of credits/],
      [6, /closing balance/],
    ])('a wrong total (column %i)', async (column, message) => {
      const e = await failBoth(changed(grid, rowOf(grid, 'Opening Balance') + 1, column, 5));
      expect([e.code, message.test(e.message)]).toEqual(['self_check', true]);
    });
    it.each([
      [4, /number of debits/],
      [5, /number of credits/],
    ])('a wrong count (column %i)', async (column, message) => {
      const e = await failBoth(changed(grid, rowOf(grid, 'Opening Balance') + 4, column, 9));
      expect([e.code, message.test(e.message)]).toEqual(['self_check', true]);
    });
    it('a date that is unreadable, outside the period or out of order', async () => {
      const unreadable = await failBoth(changed(grid, first + 1, 0, '31/02/26'));
      expect([unreadable.code, unreadable.row]).toEqual(['unreadable', first + 1]);
      const outside = await failBoth(changed(grid, first + 1, 0, '12/03/26'));
      expect([outside.code, outside.row]).toEqual(['self_check', first + 1]);
      const swapped = await failBoth(changed(grid, first + 1, 0, '21/12/26'));
      expect([swapped.code, swapped.row]).toEqual(['self_check', first + 2]);
    });
    it('an amount that is unreadable, missing, in both columns, or signed against its column', async () => {
      for (const bad of [
        changed(grid, first + 1, 4, '1.250,29'),
        changed(grid, first + 1, 4, null),
        changed(grid, first + 1, 5, 3),
        changed(grid, first + 1, 4, '+1,250.29'),
        changed(grid, first + 2, 5, '-75,000.10'),
        changed(grid, first + 1, 6, null),
        changed(grid, first + 1, 3, 'soon'),
      ]) {
        expect((await failBoth(bad)).code).toBe('unreadable');
      }
    });
    it.each(['Statement From', 'STATEMENT SUMMARY', 'Opening Balance'])(
      'no "%s"',
      async (start) => {
        const e = await failBoth(changed(grid, rowOf(grid, start), 0, 'x'));
        expect(e.code).toBe('unreadable');
      },
    );
    it('no account number', async () => {
      const index = grid.findIndex((r) => String(r[4]).startsWith('Account No')) + 1;
      expect((await failBoth(changed(grid, index, 4, 'x'))).message).toMatch(/account number/);
    });
  });
});

describe('what an HDFC narration says', () => {
  const read = (text: string, credit = false) => hdfcDetails(text, '', credit);

  it('the bill of the own credit card, paid by hand and by autopay', () => {
    const counter = { digits: '4321', bank: 'hdfc', card: true };
    expect(read('IB BILLPAY DR-HDFCXX-400000XXXXXX4321')).toMatchObject({
      hint: 'card_payment',
      counter,
    });
    expect(read('CC 000400000XXXXXX4321 AUTOPAY SI-TAD')).toMatchObject({
      hint: 'card_payment',
      counter,
    });
  });
  it('NEFT: the name, the bank and the reference in the text', () => {
    expect(read(NEFT)).toMatchObject({
      party: 'ASHA TESTER',
      counter: { bank: 'sbi' },
      refs: ['TESTH00000000001'],
      hint: null,
    });
  });
  it('IMPS: digits only with a bank the app knows', () => {
    expect(read('IMPS-412345678901-ASHA TESTER-UTIB-XXXXXXX5678-RENT')).toMatchObject({
      party: 'ASHA TESTER',
      counter: { bank: 'axis', digits: '5678' },
      refs: ['412345678901'],
    });
    expect(read('IMPS-412345678901-ASHA TESTER-ZZZZ-XXXXXXX5678-RENT').counter).toBeNull();
  });
  it('UPI: a shop when paying, a refund when returned', () => {
    const upi = 'UPI-TEST CAFE-TESTCAFE@OKTEST-UTIB0000001-412345678901-COFFEE';
    expect(read(upi)).toMatchObject({ merchant: 'TEST CAFE', party: 'TEST CAFE', hint: null });
    expect(read(upi, true)).toMatchObject({ merchant: null, party: 'TEST CAFE', hint: null });
    expect(read(`REV-${upi}`, true)).toMatchObject({ merchant: 'TEST CAFE', hint: 'refund' });
  });
  it('POS, ATM, interest, fees and mandates', () => {
    expect(read('POS 400000XXXXXX4321 TEST STORE POS DEBIT').merchant).toBe('TEST STORE');
    expect(read('NWD-400000XXXXXX4321-TEST0001-TESTCITY').hint).toBe('atm');
    expect(read('INTEREST PAID TILL 31-DEC-2026', true).hint).toBe('interest');
    expect(read('SMS CHGS INCL GST').hint).toBe('fees');
    expect(read('ACH D- TEST FUND-ABC123').party).toBe('TEST FUND');
  });
  it('an unknown text gives nothing', () => {
    expect(read('SOMETHING NEW 12')).toEqual({
      refs: [],
      merchant: null,
      party: null,
      counter: null,
      hint: null,
      original: null,
      purchaseDate: null,
    });
  });
});
