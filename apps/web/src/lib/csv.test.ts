import type { ReportMonth, Transaction } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { amount, cellText, monthsCsv, num, toCsv, transactionsCsv } from './csv';

describe('toCsv', () => {
  it('BOM, CRLF, quoting of commas, quotes and line breaks', () => {
    const csv = toCsv(
      ['A', 'B'],
      [
        ['x, y', 'say "hi"'],
        ['two\nlines', null],
      ],
    );
    expect(csv.startsWith('\uFEFFA,B\r\n')).toBe(true);
    expect(csv).toBe('\uFEFFA,B\r\n"x, y","say ""hi"""\r\n"two\nlines",\r\n');
  });

  it('guards text against formulas, never amounts', () => {
    expect(cellText('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(cellText('+91 phone')).toBe("'+91 phone");
    expect(cellText('-x')).toBe("'-x");
    expect(cellText('@cmd')).toBe("'@cmd");
    expect(cellText(amount(-1_234_50, 'INR'))).toBe('-1234.50');
    expect(cellText(amount(1500, 'JPY'))).toBe('1500');
    expect(cellText(num('3.25'))).toBe('3.25');
  });
});

const txn = (over: Partial<Transaction>): Transaction => ({
  id: 't1',
  date: '2019-04-05',
  type: 'expense',
  status: 'confirmed',
  source: 'manual',
  accountId: 'a1',
  currency: 'AED',
  amount: 10_00,
  counterAccountId: null,
  counterAmount: null,
  categoryId: 'sub',
  merchant: 'Cafe, X',
  note: null,
  refNo: null,
  location: null,
  occurredAt: null,
  utcOffset: null,
  latitude: null,
  longitude: null,
  originalAmount: null,
  originalCurrency: null,
  amountIsEstimate: false,
  baseAmount: 225_00,
  counterBaseAmount: null,
  baseRate: 225_000_000_000,
  fxRate: null,
  isAdjustment: false,
  instrumentId: null,
  folioId: null,
  quantity: null,
  charges: null,
  labels: [
    { id: 'l1', name: 'Trip' },
    { id: 'l2', name: 'Work' },
  ],
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
  ...over,
});

describe('transactionsCsv', () => {
  it('one row per transaction with category path, base amount, rate and labels', () => {
    const csv = transactionsCsv(
      [txn({})],
      [{ id: 'a1', name: 'Mashreq', currency: 'AED' }],
      [
        { id: 'food', name: 'Food', parentId: null },
        { id: 'sub', name: 'Restaurants', parentId: 'food' },
      ],
      'INR',
    );
    const [header, row] = csv.slice(1).split('\r\n');
    expect(header!.split(',')[0]).toBe('Date');
    expect(row).toBe(
      '2019-04-05,expense,Mashreq,,10.00,AED,,,,,225.00,22.5,Food,Restaurants,"Cafe, X",,Trip; Work,,,,,manual,confirmed,no,t1,',
    );
  });

  it('an investment names its instrument, platform, quantity and charges', () => {
    const csv = transactionsCsv(
      [
        txn({
          type: 'investment',
          currency: 'INR',
          amount: 1_020_00,
          baseAmount: null,
          baseRate: null,
          categoryId: null,
          merchant: null,
          labels: [],
          instrumentId: 'i1',
          folioId: 'f1',
          quantity: 12_500,
          charges: 20_00,
        }),
      ],
      [{ id: 'a1', name: 'Bank', currency: 'INR' }],
      [],
      'INR',
      [{ id: 'i1', name: 'Alpha Mills', folios: [{ id: 'f1', platform: 'Broker' }] }],
    );
    const [header, row] = csv.slice(1).split('\r\n');
    expect(header).toContain(',Labels,Instrument,Platform,Quantity,Charges,Source,');
    expect(row).toContain(',,Alpha Mills,Broker,12.5,20.00,manual,');
  });
});

describe('transactionsCsv with somebody else’s part (SPEC §6.2 Owed)', () => {
  const accounts = [
    { id: 'a1', name: 'Test Bank', currency: 'AED' },
    { id: 'co', name: 'Test Co', currency: 'AED' },
  ];
  const categories = [
    { id: 'food', name: 'Food', parentId: null },
    { id: 'salary', name: 'Salary', parentId: null },
  ];
  /** The file's rows by column name. */
  const read = (csv: string) => {
    const [header, ...rows] = csv.slice(1).trimEnd().split('\r\n');
    const names = header!.split(',');
    expect(names.at(-1)).toBe('Part of');
    return rows.map((r) => Object.fromEntries(r.split(',').map((v, i) => [names[i]!, v])));
  };
  const part = (amount: number, baseAmount: number) => ({
    id: 'p1',
    accountId: 'co',
    amount,
    currency: 'AED',
    baseAmount,
    note: null,
  });

  it('an expense is the payment and the refund linked to it; their sum is the owner’s share', () => {
    const rows = read(
      transactionsCsv(
        [
          txn({
            categoryId: 'food',
            merchant: 'Skyline Hotel',
            amount: 300_00,
            baseAmount: 6_900_00,
            part: part(200_00, 4_600_00),
          }),
          txn({ id: 't2', categoryId: 'food', merchant: 'Cafe', amount: 5_00, baseAmount: 115_00 }),
        ],
        accounts,
        categories,
        'INR',
      ),
    );
    expect(
      rows.map((r) => [r.Type, r.Account, r['Amount in base'], r.Category, r.Id, r['Part of']]),
    ).toEqual([
      ['expense', 'Test Bank', '6900.00', 'Food', 't1', ''],
      ['refund', 'Test Co', '4600.00', 'Food', 'p1', 't1'],
      ['expense', 'Test Bank', '115.00', 'Food', 't2', ''],
    ]);
  });

  it('a payment received is a transfer and the income linked to it', () => {
    const rows = read(
      transactionsCsv(
        [
          txn({
            type: 'income',
            categoryId: 'salary',
            merchant: 'Test Co',
            amount: 10_000_00,
            baseAmount: 230_000_00,
            part: part(420_00, 9_660_00),
          }),
        ],
        accounts,
        categories,
        'INR',
      ),
    );
    expect(
      rows.map((r) => [
        r.Type,
        r.Account,
        r['To account'],
        r.Amount,
        r['Received amount'],
        r['Amount in base'],
        r.Category,
        r['Part of'],
      ]),
    ).toEqual([
      ['transfer', 'Test Co', 'Test Bank', '10000.00', '10000.00', '230000.00', '', ''],
      ['income', 'Test Co', '', '9580.00', '', '220340.00', 'Salary', 't1'],
    ]);
  });
});

describe('monthsCsv', () => {
  it('figures in the report currency; savings rate as a percentage; FX effect and market gain', () => {
    const m = {
      month: '2019-04',
      kind: 'imported',
      status: 'locked',
      combinedInto: null,
      income: 51_000_00,
      spending: 3_000_00,
      unaccountedRecorded: 0,
      unaccountedUnexplained: 500_00,
      savings: 47_500_00,
      savingsRateBp: 9314,
      netInvested: 10_000_00,
      totalCash: 100_000_00,
      cashAssetEq: 300_000_00,
      fxEffect: null,
      marketGain: 2_500_00,
      notes: '=from the sheet',
    } as ReportMonth;
    const csv = monthsCsv({ months: [m], currency: 'INR' });
    expect(csv.split('\r\n')[1]).toBe(
      "2019-04,imported,locked,,51000.00,3000.00,0.00,500.00,47500.00,93.14,10000.00,100000.00,300000.00,,2500.00,'=from the sheet",
    );
  });
});
