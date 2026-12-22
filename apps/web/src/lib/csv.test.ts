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
      '2019-04-05,expense,Mashreq,,10.00,AED,,,,,225.00,22.5,Food,Restaurants,"Cafe, X",,Trip; Work,,,,,manual,confirmed,no,t1',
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
