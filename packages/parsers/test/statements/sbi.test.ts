import { describe, expect, it } from 'vitest';
import { sbiDetails } from '../../src/statements/sbi';
import { sbiGrid, type BuildSbi, type Grid } from './build';
import { changed, failBoth, parseBoth, rowOf } from './helpers';

const statement: BuildSbi = {
  from: '2026-10-01',
  to: '2026-12-15',
  opening: 5_000_025,
  printedOn: '2026-12-20',
  clearBalance: 9_999_900,
  rows: [
    {
      date: '2026-10-05',
      amount: 2_500_000,
      text: 'DEP TFR   NEFT*HDFC0000001*TESTH00000000001*ASHA TESTER\n *BA   0010000000001 AT 01234 TEST BRANCH',
    },
    {
      date: '2026-10-12',
      amount: -1_234_567,
      text: 'DIRECT DR   0010000001111 OF Ms. ASHA  T\n ester AT 01234 TEST BRANCH',
    },
    { date: '2026-11-30', amount: 12_345, text: 'INTERES\n T CREDIT' },
  ],
};
const grid = sbiGrid(statement);
const first = rowOf(grid, 'Date') + 1;
// "Date of Statement" also starts with "Date".
const header = grid.findIndex((r) => r[0] === 'Date') + 1;
const row = (n: number) => header + n;

describe('SBI statement', () => {
  it('reads the account, the period and the rows, with broken words joined', async () => {
    const s = await parseBoth(grid);
    expect(s).toMatchObject({
      parserId: 'sbi',
      institution: 'sbi',
      kind: 'bank',
      currency: 'INR',
      digits: '9876',
      from: '2026-10-01',
      to: '2026-12-15',
      opening: 5_000_025,
      closing: 6_277_803,
      check: 'full',
    });
    expect(first).toBeLessThan(header);
    expect(s.rows.map((r) => [r.date, r.amount, r.balance, r.description])).toEqual([
      [
        '2026-10-05',
        2_500_000,
        7_500_025,
        'DEP TFR NEFT*HDFC0000001*TESTH00000000001*ASHA TESTER*BA 0010000000001 AT 01234 TEST BRANCH',
      ],
      [
        '2026-10-12',
        -1_234_567,
        6_265_458,
        'DIRECT DR 0010000001111 OF Ms. ASHA Tester AT 01234 TEST BRANCH',
      ],
      ['2026-11-30', 12_345, 6_277_803, 'INTEREST CREDIT'],
    ]);
    // Without a reference the fingerprint has the start of the text.
    expect(s.rows.map((r) => r.key)).toEqual([
      '2026-10-05|2500000|7500025|TESTH00000000001|1',
      '2026-10-12|-1234567|6265458|direct dr 0010000001111 of ms. asha test|1',
      '2026-11-30|12345|6277803|interest credit|1',
    ]);
  });

  it("the clear balance is the download day's, never the closing balance", async () => {
    const s = await parseBoth(grid);
    expect(s.asOf).toEqual({ date: '2026-12-20', balance: 9_999_900 });
    expect(s.closing).toBe(6_277_803);
  });

  it('no later balance on the last day itself, or while money is uncleared', async () => {
    const same = await parseBoth(sbiGrid({ ...statement, printedOn: '2026-12-15' }));
    const uncleared = await parseBoth(sbiGrid({ ...statement, uncleared: 5_000 }));
    expect([same.asOf, uncleared.asOf]).toEqual([null, null]);
    const overdrawn = await parseBoth(sbiGrid({ ...statement, clearBalance: -100 }));
    expect(overdrawn.asOf?.balance).toBe(-100);
  });

  it('dates and amounts as real cells give the same statement and fingerprints', async () => {
    expect(await parseBoth(sbiGrid({ ...statement, realCells: true }))).toEqual(
      await parseBoth(grid),
    );
  });

  it('newest first, labels in their own cells and empty rows change nothing', async () => {
    const rows = grid.slice(header, header + 3).reverse();
    const other: Grid = [
      ['Account Number', ':', '10000009876'],
      ...grid.slice(0, header - 1).map((r) => (/Account Number/.test(String(r[1])) ? [r[0]!] : r)),
      [],
      grid[header - 1]!,
      ...rows,
      ...grid.slice(header + 3),
    ];
    expect(await parseBoth(other)).toEqual(await parseBoth(grid));
  });

  it('a period without transactions', async () => {
    const s = await parseBoth(sbiGrid({ ...statement, rows: [] }));
    expect([s.rows.length, s.opening, s.closing]).toEqual([0, 5_000_025, 5_000_025]);
  });

  describe('refuses, naming the row or the total', () => {
    it('a changed amount, and a missing row', async () => {
      const e = await failBoth(changed(grid, row(2), 3, '12345.68'));
      expect([e.code, e.row]).toEqual(['self_check', row(2)]);
      const missing = await failBoth(grid.filter((_, i) => i !== header + 1));
      expect([missing.code, missing.row]).toEqual(['self_check', row(2)]);
    });
    it.each([
      [0, '1.00CR', /opening balance/],
      [1, '7', /number of debits/],
      [2, '7', /number of credits/],
      [3, '1.00', /total of debits/],
      [4, '1.00', /total of credits/],
      [5, '62,778.03DR', /closing balance/],
    ])('a wrong figure in the summary (column %i)', async (column, cell, message) => {
      const figures = rowOf(grid, 'Brought Forward') + 1;
      const e = await failBoth(changed(grid, figures, column, cell));
      expect([e.code, message.test(e.message)]).toEqual(['self_check', true]);
    });
    it('day and month swapped by a spreadsheet', async () => {
      // 05/10 read as 10 May, and 12/10 as 10 December, which is inside the period.
      const outside = await failBoth(changed(grid, row(1), 0, { date: '2026-05-10' }));
      expect([outside.code, outside.row]).toEqual(['self_check', row(1)]);
      const order = await failBoth(changed(grid, row(2), 0, { date: '2026-12-10' }));
      expect([order.code, order.row]).toEqual(['self_check', row(3)]);
    });
    it('no summary', async () => {
      const e = await failBoth(grid.slice(0, header + 3));
      expect([e.code, /summary/.test(e.message)]).toEqual(['unreadable', true]);
    });
  });
});

describe('what an SBI narration says', () => {
  const read = (text: string, credit = false) => sbiDetails(text, '', credit);

  it('NEFT names the sender, his bank and the reference that the other bank prints too', () => {
    expect(
      read('DEP TFR NEFT*HDFC0000001*TESTH00000000001*ASHA TESTER*BA 001 AT 01234', true),
    ).toMatchObject({
      party: 'ASHA TESTER',
      counter: { bank: 'hdfc' },
      refs: ['TESTH00000000001'],
    });
  });
  it('a direct debit to another SBI account: its digits, which are no reference', () => {
    expect(read('DIRECT DR 0010000001111 OF Ms. ASHA TESTER AT 01234 TEST BRANCH')).toMatchObject({
      party: 'ASHA TESTER',
      counter: { digits: '1111', bank: 'sbi' },
      refs: [],
    });
  });
  it('UPI and IMPS', () => {
    const upi = 'WDL TFR UPI/DR/412345678901/TEST CAFE/UTIB/testcafe/COFFEE';
    expect(read(upi)).toMatchObject({
      merchant: 'TEST CAFE',
      counter: { bank: 'axis' },
      refs: ['412345678901'],
    });
    expect(read(upi.replace('DR', 'REV'), true).hint).toBe('refund');
    expect(read('DEP TFR IMPS/412345678901/HDFC-xx1234-ASHA TESTER/RENT', true)).toMatchObject({
      party: 'ASHA TESTER',
      counter: { bank: 'hdfc', digits: '1234' },
      refs: ['412345678901'],
    });
  });
  it('interest, ATM and fees', () => {
    expect(read('INTEREST CREDIT', true).hint).toBe('interest');
    expect(read('ATM WDL ATM CASH 1234 TESTCITY').hint).toBe('atm');
    expect(read('DEBIT CARD AMC CHARGES').hint).toBe('fees');
  });
});
