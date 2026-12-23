import { describe, expect, it } from 'vitest';
import { axisDetails } from '../../src/statements/axis-bank';
import { matchStatementAccount, reconcile } from '../../src/statements/index';
import { axisBankGrid, type BuildStatement, type Grid } from './build';
import { changed, failBoth, parseBoth, rowOf } from './helpers';
import { account, input } from './matching';

const INTEREST = 'SB:900000000006789:Int.Pd:01-07-2026 to 30-09-2026';
const REFUND = 'CREDIT BALANCE REFUND 0000000000000001-4321';

const statement: BuildStatement = {
  from: '2026-09-01',
  to: '2026-12-23',
  opening: 1_000_000,
  rows: [
    { date: '2026-09-30', amount: 12_345, text: INTEREST },
    { date: '2026-12-04', amount: 250_000, text: REFUND },
    { date: '2026-12-04', amount: -50_050, text: 'SOMETHING NEW/1', ref: '000123' },
    { date: '2026-12-10', amount: -1, text: 'SOMETHING NEW/2' },
  ],
};
const grid = axisBankGrid(statement);
const first = rowOf(grid, 'SRL NO') + 1;
const [SERIAL, DATE, TEXT, DR, CR, BAL] = [0, 1, 3, 4, 5, 6];

describe('Axis bank statement', () => {
  it('reads the account, padded amounts and blank columns; the opening comes from the first row', async () => {
    const s = await parseBoth(grid);
    expect(s).toMatchObject({
      parserId: 'axis-bank',
      institution: 'axis',
      kind: 'bank',
      // Not printed in the file.
      currency: 'INR',
      digits: '6789',
      from: '2026-09-01',
      to: '2026-12-23',
      opening: 1_000_000,
      closing: 1_212_294,
      asOf: null,
      // The bank prints no totals, only running balances.
      check: 'chain',
    });
    expect(s.rows.map((r) => [r.date, r.amount, r.balance, r.description, r.hint])).toEqual([
      ['2026-09-30', 12_345, 1_012_345, INTEREST, 'interest'],
      ['2026-12-04', 250_000, 1_262_345, REFUND, 'card_payment'],
      ['2026-12-04', -50_050, 1_212_295, 'SOMETHING NEW/1', null],
      ['2026-12-10', -1, 1_212_294, 'SOMETHING NEW/2', null],
    ]);
    // A cheque number is too short to identify a payment.
    expect(s.rows[2]!.refs).toEqual([]);
    expect(s.rows[2]!.key).toBe('2026-12-04|-50050|1212295|something new/1|1');
  });

  it('the disclaimers and the legend below the rows are never part of a row', async () => {
    const close = grid.filter((r, i) => i < first + 3 || r.length > 0);
    expect(await parseBoth(close)).toEqual(await parseBoth(grid));
  });

  it('a text broken over two rows is joined', async () => {
    const more = grid.toSpliced(first + 2, 0, [null, null, null, 'AND MORE']);
    expect((await parseBoth(more)).rows[2]!.description).toBe('SOMETHING NEW/1 AND MORE');
  });

  it('newest first gives the same rows', async () => {
    const rows = grid.slice(first - 1, first + 3).reverse();
    const newest: Grid = grid.toSpliced(first - 1, 4, ...rows.map((r, i) => r.with(SERIAL, i + 1)));
    expect(await parseBoth(newest)).toEqual(await parseBoth(grid));
  });

  it('a balance below zero, and a dash for no cheque number', async () => {
    const s = await parseBoth(
      axisBankGrid({
        ...statement,
        opening: 100,
        rows: [{ date: '2026-12-01', amount: -5_000, text: 'OUT', ref: '-' }],
      }),
    );
    expect([s.opening, s.closing, s.rows[0]!.balance, s.rows[0]!.refs]).toEqual([
      100,
      -4_900,
      -4_900,
      [],
    ]);
  });

  it('leading empty rows may be missing', async () => {
    expect(await parseBoth([[], ...grid])).toEqual(await parseBoth(grid));
  });

  describe('refuses, naming the row', () => {
    it.each([
      ['a changed amount', changed(grid, first + 2, DR, '500.51'), first + 2],
      ['a changed balance', changed(grid, first + 2, BAL, '1.00'), first + 2],
      // The balances alone can't show this one: the statement would only open later.
      ['a missing first row', grid.toSpliced(first - 1, 1), first],
      ['a missing row', grid.toSpliced(first, 1), first + 1],
      ['a date outside the period', changed(grid, first + 3, DATE, '24-12-2026'), first + 3],
      ['a day and month swapped', changed(grid, first + 1, DATE, '12-04-2026'), first + 1],
      ['a date out of order', changed(grid, first + 1, DATE, '29-09-2026'), first + 1],
    ])('%s', async (_, bad, row) => {
      const e = await failBoth(bad);
      expect([e.code, e.row]).toEqual(['self_check', row]);
    });

    it('rows that cancel out and are missing', async () => {
      const whole = axisBankGrid({
        ...statement,
        rows: [
          { date: '2026-12-01', amount: 100, text: 'A' },
          { date: '2026-12-02', amount: -500, text: 'B' },
          { date: '2026-12-02', amount: 500, text: 'C' },
          { date: '2026-12-03', amount: 200, text: 'D' },
        ],
      });
      const e = await failBoth(whole.toSpliced(first, 2));
      expect([e.code, e.row]).toEqual(['self_check', first + 1]);
    });

    it.each([
      ['an unreadable date with amounts beside it', DATE, '4th December'],
      ['a sign that disagrees with its column', CR, '-2,500.00'],
      ['an unreadable balance', BAL, 'n/a'],
      ['no amount', CR, ' '],
    ])('%s', async (_, column, cell) => {
      const e = await failBoth(changed(grid, first + 1, column, cell));
      expect([e.code, e.row]).toEqual(['unreadable', first + 1]);
    });

    it('no transactions: the bank prints no balance then', async () => {
      const e = await failBoth(axisBankGrid({ ...statement, rows: [] }));
      expect([e.code, /no transactions/.test(e.message)]).toEqual(['unreadable', true]);
    });

    it('no account number or period', async () => {
      const line = rowOf(grid, 'Statement of Axis');
      const none = changed(grid, line, 0, 'Statement of Axis Account No - x');
      expect((await failBoth(none)).message).toMatch(/account number/);
      const dates = changed(grid, line, 0, 'Statement of Axis Account No - 900000000006789');
      expect((await failBoth(dates)).message).toMatch(/period/);
    });
  });

  it('a text of an unknown kind still gives the whole row', async () => {
    const s = await parseBoth(changed(grid, first + 2, TEXT, 'XYZ/??/9-9'));
    expect(s.rows[2]).toMatchObject({
      amount: -50_050,
      description: 'XYZ/??/9-9',
      merchant: null,
      party: null,
      counter: null,
      hint: null,
    });
  });
});

describe('in the review', () => {
  const AXIS = account({ id: 'axis', name: 'Axis Bank', last4: '6789' });
  const CARD = account({ id: 'axis-card', name: 'Axis Flipkart', type: 'credit_card' });
  const draftsWith = async (card: typeof CARD) => {
    const s = await parseBoth(grid);
    const accounts = [AXIS, card];
    expect(matchStatementAccount(s, accounts).accountId).toBe('axis');
    return reconcile(input(s, { account: AXIS, accounts, months: [] })).rows.map((r) =>
      r.state === 'new' ? { ...r.draft, missing: r.missing } : r.state,
    );
  };

  it("a card's refunded credit balance is a transfer from that card", async () => {
    expect((await draftsWith({ ...CARD, last4: '4321' }))[1]).toMatchObject({
      type: 'transfer',
      otherAccountId: 'axis-card',
      missing: [],
    });
  });
  it('without that card in the app it asks for the account: it is not income', async () => {
    expect((await draftsWith({ ...CARD, last4: '9999' }))[1]).toMatchObject({
      type: 'transfer',
      otherAccountId: null,
      missing: ['account'],
    });
  });
  it('an unknown text asks for its category', async () => {
    expect((await draftsWith(CARD))[2]).toMatchObject({ type: 'expense', missing: ['category'] });
  });
});

describe('what an Axis narration says', () => {
  const read = (text: string, credit = false) => axisDetails(text, '', credit);

  // The two kinds in the owner's sample.
  it('interest, only as money in', () => {
    expect(read(INTEREST, true).hint).toBe('interest');
    expect(read(INTEREST).hint).toBeNull();
  });
  it('a card refund names the card, and its long number is no reference', () => {
    expect(read(REFUND, true)).toMatchObject({
      hint: 'card_payment',
      counter: { digits: '4321', bank: 'axis', card: true },
      refs: [],
    });
    expect(read(REFUND)).toMatchObject({ hint: null, counter: null });
  });

  describe('unverified: formats never seen on a statement of the owner', () => {
    it("a card's bill is never an expense; the card is named where it is printed", () => {
      expect(read('CreditCard Payment XX 4321')).toMatchObject({
        hint: 'card_payment',
        counter: { digits: '4321', card: true },
      });
      for (const text of ['CreditCard Payment', 'BRN-Card Payment', 'BRN-PYMT-CARD'])
        expect(read(text)).toMatchObject({ hint: 'card_payment', counter: null });
      expect(read('CreditCard Payment XX 4321', true).hint).toBeNull();
    });
    it('NEFT: the reference and the name', () => {
      expect(read('NEFT/TESTH00000000001/A TESTER/TEST BANK/', true)).toMatchObject({
        refs: ['TESTH00000000001'],
        party: 'A TESTER',
        merchant: null,
      });
    });
    it('UPI: the reference and the name, whatever order follows', () => {
      for (const rest of ['TestBank /Eating Out', 'UPI/Test Bank Ltd', 'UPI'])
        expect(read(`UPI/P2M/412345678901/TESTCAFE /${rest}`)).toMatchObject({
          refs: ['412345678901'],
          party: 'TESTCAFE',
          merchant: 'TESTCAFE',
          counter: null,
        });
      expect(read('UPI/P2A/412345678901/ASHA TEST/TestBank/UPI', true)).toMatchObject({
        party: 'ASHA TEST',
        merchant: null,
      });
    });
    it('IMPS: a name, never a shop', () => {
      expect(read('IMPS/P2A/412345678901/ASHA TEST/TESTBAN/X999')).toMatchObject({
        refs: ['412345678901'],
        party: 'ASHA TEST',
        merchant: null,
      });
    });
    it('an online card purchase, cash and charges', () => {
      expect(read('ECOM PUR/TESTSHOP/TESTTOWN/011226').merchant).toBe('TESTSHOP');
      expect(read('ATM-CASH-AXIS/TEST/0001/011226').hint).toBe('atm');
      expect(read('ATM-CASH/TESTTOWN/011226').hint).toBe('atm');
      expect(read('CWDR/TESTTOWN').hint).toBe('atm');
      expect(read('Consolidated Charges for A/c').hint).toBe('fees');
      expect(read('GST @18% on Charge').hint).toBe('fees');
    });
    // Returned deposits may include the deposit itself, so REV SWEEP isn't interest.
    it.each([
      'NEFT/MB/TESTH00000000001/A TESTER/TEST BANK',
      'POS/TESTSHOP/TESTTOWN/011226',
      'REV SWEEP 0000000001',
    ])('nothing is taken from "%s"', (text) => {
      expect(read(text)).toMatchObject({ refs: [], party: null, merchant: null, hint: null });
    });
  });
});
