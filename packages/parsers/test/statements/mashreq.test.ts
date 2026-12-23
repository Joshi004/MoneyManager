import { describe, expect, it } from 'vitest';
import { mashreqDetails } from '../../src/statements/mashreq';
import { mashreqGrid, type BuildMashreq, type Grid } from './build';
import { changed, failBoth, parseBoth, rowOf } from './helpers';

const IBAN = 'AE070330000010000001234';
const SALARY = `Salary    FUND TRANSFER - 010000001234 - TESTER WORKS LLC-AED-010000009-010000001234 SALARY /${IBAN}\nTESTER WORKS SRN: P000000000001ABC`;
const visa = (bought: string, place: string, amount: string) =>
  `Visa Purchase 001 ${bought} 123456 ${place} ${amount} 4321`;

const statement: BuildMashreq = {
  from: '2026-11-23',
  to: '2026-12-23',
  opening: 120_000,
  rows: [
    { date: '2026-11-25', amount: 1_500_000, text: SALARY, ref: '001TEST000000001' },
    {
      date: '2026-12-04',
      valueDate: '2026-12-03',
      amount: -1_250,
      text: visa('01/DEC/2026', 'TESTCAFE DEIRA AED DUBAI', 'AED 12.5'),
      ref: '001TEST00000002a',
    },
    {
      date: '2026-12-04',
      amount: -4_700,
      text: visa('02/DEC/2026', 'TESTAPP USD SAN TOWN', 'USD 12.50'),
      ref: '001TEST000000003',
    },
    { date: '2026-12-10', amount: 1_250, text: 'SOMETHING NEW', ref: '001TEST000000004' },
  ],
};
const grid = mashreqGrid(statement);
const first = rowOf(grid, 'Date') + 1;

describe('Mashreq statement', () => {
  it('reads the account and signed amounts; the opening comes from the first row', async () => {
    const s = await parseBoth(grid);
    expect(s).toMatchObject({
      parserId: 'mashreq',
      institution: 'mashreq',
      kind: 'bank',
      currency: 'AED',
      digits: '5678',
      from: '2026-11-23',
      to: '2026-12-23',
      opening: 120_000,
      closing: 1_615_300,
      asOf: null,
      // The bank prints no totals, only running balances.
      check: 'chain',
    });
    expect(s.rows.map((r) => [r.date, r.valueDate, r.purchaseDate, r.amount])).toEqual([
      ['2026-11-25', '2026-11-25', null, 1_500_000],
      ['2026-12-04', '2026-12-03', '2026-12-01', -1_250],
      ['2026-12-04', '2026-12-04', '2026-12-02', -4_700],
      ['2026-12-10', '2026-12-10', null, 1_250],
    ]);
    expect(s.rows[1]!.key).toBe('2026-12-04|-1250|1618750|1TEST00000002A|1');
    expect(s.rows[2]).toMatchObject({
      merchant: 'TESTAPP',
      original: { amount: 1_250, currency: 'USD' },
    });
  });

  it('newest first gives the same statement', async () => {
    const newest: Grid = [...grid.slice(0, first - 1), ...grid.slice(first - 1).reverse()];
    expect(await parseBoth(newest)).toEqual(await parseBoth(grid));
  });

  it('when the balances fit both ways round, the dates decide', async () => {
    const back = mashreqGrid({
      ...statement,
      opening: 100_000,
      rows: [
        { date: '2026-12-01', amount: 10_000, text: 'IN' },
        { date: '2026-12-02', amount: -10_000, text: 'OUT' },
      ],
    });
    const newest: Grid = [...back.slice(0, first - 1), ...back.slice(first - 1).reverse()];
    for (const s of [await parseBoth(back), await parseBoth(newest)]) {
      expect([s.opening, s.closing, s.rows.map((r) => r.description)]).toEqual([
        100_000,
        100_000,
        ['IN', 'OUT'],
      ]);
    }
  });

  it('an account in another currency', async () => {
    expect((await parseBoth(mashreqGrid({ ...statement, currency: 'USD' }))).currency).toBe('USD');
  });

  it('leading empty rows may be missing', async () => {
    expect(await parseBoth(grid.slice(1))).toEqual(await parseBoth(grid));
  });

  describe('refuses, naming the row', () => {
    it.each([
      ['a changed amount', changed(grid, first + 1, 5, '-12.51'), first + 1],
      ['a changed balance', changed(grid, first + 2, 6, '1.00'), first + 2],
      ['a missing row', grid.filter((_, i) => i !== first), first + 1],
      ['a date outside the period', changed(grid, first + 3, 0, '24 Dec 2026'), first + 3],
    ])('%s', async (_, bad, row) => {
      const e = await failBoth(bad);
      expect([e.code, e.row]).toEqual(['self_check', row]);
    });
    it('a sign that disagrees with its column', async () => {
      const plus = await failBoth(changed(grid, first + 1, 5, '+12.50'));
      expect([plus.code, plus.row]).toEqual(['unreadable', first + 1]);
      const minus = await failBoth(changed(grid, first, 4, '-15,000.00'));
      expect([minus.code, minus.row]).toEqual(['unreadable', first]);
    });
    it('an unreadable date with amounts beside it', async () => {
      const e = await failBoth(changed(grid, first + 1, 0, '4th December'));
      expect([e.code, e.row]).toEqual(['unreadable', first + 1]);
    });
    it('no transactions: the bank prints no balance then', async () => {
      const e = await failBoth(mashreqGrid({ ...statement, rows: [] }));
      expect([e.code, /no transactions/.test(e.message)]).toEqual(['unreadable', true]);
    });
    it('no period, account number or currency', async () => {
      const e = await failBoth(changed(grid, rowOf(grid, 'Account Number'), 1, 'x'));
      expect(e.message).toMatch(/account number/);
      const c = await failBoth(changed(grid, rowOf(grid, 'Account Currency'), 1, 'ZZQ'));
      expect(c.message).toMatch(/currency/);
      const p = await failBoth(
        changed(grid, rowOf(grid, 'Account Transactions'), 1, ' 1 to 2 Dec 2026'),
      );
      expect(p.message).toMatch(/period/);
    });
  });
});

describe('what a Mashreq description says', () => {
  const read = (text: string, credit = false) => mashreqDetails(text, '', credit, 'AED');

  it('salary between two Mashreq accounts names the other account and its holder', () => {
    expect(read(SALARY, true)).toMatchObject({
      party: 'TESTER WORKS LLC',
      counter: { digits: '1234', bank: 'mashreq' },
      refs: ['P000000000001ABC'],
      hint: null,
    });
  });
  it.each([
    ['TESTCAFE DEIRA AED DUBAI', 'TESTCAFE DEIRA'],
    ['TEST GROCERY LLC AED AL TOWN', 'TEST GROCERY LLC'],
    // "ALL" is a currency code too: the last code is the one before the city.
    ['TEST ALL STORES AED DUBAI', 'TEST ALL STORES'],
    ['TESTSHOP', 'TESTSHOP'],
  ])('a card spend at "%s"', (place, merchant) => {
    expect(read(visa('01/DEC/2026', place, 'AED 9'))).toMatchObject({
      merchant,
      purchaseDate: '2026-12-01',
      original: null,
    });
  });
  it('a refund to the card', () => {
    const text = visa('01/DEC/2026', 'TESTSHOP AED DUBAI', 'AED 9').replace('Purchase', 'Refund');
    expect(read(text, true)).toMatchObject({ merchant: 'TESTSHOP', hint: 'refund' });
  });
  it('sent to another bank: the name and the trace, and no digits of a foreign bank', () => {
    expect(
      read('IPP TRANSFER AE070340000010000001234 - TEST LANDLORD - /REF/ RENT - T_TEST0000000001'),
    ).toMatchObject({ party: 'TEST LANDLORD', counter: null, refs: ['TTEST0000000001'] });
    expect(read(`IPP TRANSFER ${IBAN} - TESTER - /REF/ OWN - T_TEST0000000001`).counter).toEqual({
      digits: '1234',
      bank: 'mashreq',
    });
  });
  it('received from abroad: the name on the next line is not joined to the number', () => {
    expect(
      read(
        'Inward Remittance FUND TRANSFER /00000000005678\n1/TEST CLIENT LLP /ROC/X/PAYMENT CODE:TST SRN:0000000012345678 /SHA',
        true,
      ),
    ).toMatchObject({
      party: 'TEST CLIENT LLP',
      counter: { digits: '5678' },
      refs: ['12345678'],
    });
    expect(
      read(
        'Inward Remittance FUND TRANSFER /AE070340000010000001234\nTEST SHOP LLC /REF/REFUND TO TESTER SRN:TEST0000000009 //REC/0000000000001234567890 /BEN',
        true,
      ),
    ).toMatchObject({
      party: 'TEST SHOP LLC',
      counter: null,
      refs: ['TEST0000000009', '1234567890'],
    });
  });
  it('ATM, interest and fees', () => {
    expect(read('Visa ATM Cash Withdrawal 001').hint).toBe('atm');
    expect(read('Interest for December', true).hint).toBe('interest');
    expect(read('VAT on charges').hint).toBe('fees');
    expect(read('Monthly fee').hint).toBe('fees');
  });
});
