import { describe, expect, it } from 'vitest';
import {
  counterAt,
  day,
  findTitles,
  oneLine,
  originalOf,
  parseMoney,
  refsOf,
  rowLines,
  unwrap,
} from '../../src/statements/cells';

describe('parseMoney', () => {
  it.each([
    ['1234.5', 123450, null],
    ['1,234.50', 123450, null],
    ['12,34,567.89', 123456789, null],
    ['1,234,567.89', 123456789, null],
    ['+1,234.50', 123450, '+'],
    ['-0.05', 5, '-'],
    ['−12.00', 1200, '-'],
    ['₹ 1,000.00', 100000, null],
    ['INR 10.25', 1025, null],
    ['99,999.99CR', 9999999, 'cr'],
    ['99,999.99 Dr', 9999999, 'dr'],
    ['0.00', 0, null],
    [' 7 ', 700, null],
    ['1.500', 150, null],
    [1234.5, 123450, null],
    [-20, 2000, '-'],
    [0.1 + 0.2, 30, null],
    [1234567.89, 123456789, null],
    [8.29 * 100, 82900, null],
  ])('%s', (cell, minor, mark) => {
    expect(parseMoney(cell, 'INR')).toEqual({ minor, mark });
  });

  it('never goes through a float: every paisa of a large amount is kept', () => {
    for (const paise of [1, 9, 10, 29, 57, 58, 99]) {
      const text = `83,45,678.${String(paise).padStart(2, '0')}`;
      const minor = 834567800 + paise;
      expect(parseMoney(text, 'INR')?.minor).toBe(minor);
      expect(parseMoney(Number(text.replaceAll(',', '')), 'INR')?.minor).toBe(minor);
    }
  });

  it.each([null, '', '  ', '-'])('an empty cell (%j) is null', (cell) => {
    expect(parseMoney(cell, 'INR')).toBeNull();
  });

  it.each([
    'abc',
    '1.234,50',
    '12,34',
    '1,2345.00',
    '1.005',
    '+5 DR',
    '-+5',
    'USD 5.00',
    '1.2.3',
    '1e5',
    '5 6',
    '(5.00)',
    '99999999999999',
    '#ERROR',
    '2026-12-03',
    1.005,
    1e20,
  ])('refuses %s instead of guessing', (cell) => {
    expect(parseMoney(cell, 'INR')).toBeUndefined();
  });

  it("follows the currency's decimals", () => {
    expect(parseMoney('1,500', 'JPY')).toEqual({ minor: 1500, mark: null });
    expect(parseMoney('1.5', 'JPY')).toBeUndefined();
    expect(parseMoney('1.234', 'KWD')).toEqual({ minor: 1234, mark: null });
  });
});

describe('day', () => {
  it.each([
    ['03/12/26', '2026-12-03'],
    ['03/12/2026', '2026-12-03'],
    ['03-12-2026', '2026-12-03'],
    ['03 Dec 2026', '2026-12-03'],
    ['03 Dec, 2026', '2026-12-03'],
    ['03/DEC/2026', '2026-12-03'],
    [' 3 September 2026 ', '2026-09-03'],
    ['2026-12-03', '2026-12-03'],
  ])('%s, day first', (text, date) => {
    expect(day(text)).toBe(date);
  });

  it.each([
    '31/02/2026',
    '12/31/2026',
    '03/12-2026',
    '03 Foo 2026',
    '2026-13-01',
    '3 to 5 Dec 2026',
    '',
    46000,
    null,
  ])('%s is no date', (cell) => {
    expect(day(cell)).toBeNull();
  });
});

describe('text helpers', () => {
  it('unwrap joins words broken by a line break and one space, and collapses spaces', () => {
    expect(unwrap(' INTERES\n T CREDIT')).toBe('INTEREST CREDIT');
    expect(unwrap(' OF Ms. ASHA  \n TESTER\r\n S  AT')).toBe('OF Ms. ASHA TESTERS AT');
    expect(oneLine(' a\n b  c ')).toBe('a b c');
  });

  it('refsOf normalises, drops short ones and repeats, and keeps the order', () => {
    expect(refsOf('0000412345678901', 'abc', null, '412345678901', 'testn12345678901')).toEqual([
      '412345678901',
      'TESTN12345678901',
    ]);
  });

  it('counterAt knows the banks of the app and nothing about others', () => {
    expect(counterAt('SBIN0001234')).toEqual({ bank: 'sbi' });
    expect(counterAt('HDFC', 'XXXXXX4321')).toEqual({ bank: 'hdfc', digits: '4321' });
    expect(counterAt('UTIB', 'xx321')).toEqual({ bank: 'axis' });
    expect(counterAt('ZZZZ0001234', '4321')).toBeNull();
  });

  it('originalOf takes real currencies other than the own one', () => {
    expect(originalOf('USD', '1,012.50', 'INR')).toEqual({ amount: 101250, currency: 'USD' });
    expect(originalOf('INR', '12.50', 'INR')).toBeNull();
    expect(originalOf('ZZQ', '12.50', 'INR')).toBeNull();
    expect(originalOf('USD', '0', 'INR')).toBeNull();
  });
});

describe('finding rows', () => {
  const table = {
    name: 'x',
    rows: [[], ['Date', null, ' Amount  Due '], ['Date', 'Amount due', 'x'], ['A :', 12.5]],
  };
  it('titles match whole rows, whatever the case, spacing and empty cells between', () => {
    expect(findTitles(table, ['date', 'Amount due'])).toEqual({ index: 1, columns: [0, 2] });
    expect(findTitles(table, ['Date'])).toBeNull();
    expect(findTitles(table, ['Da', 'Amount'], { loose: true })?.index).toBe(1);
    expect(findTitles(table, ['Da', 'Amount'], { loose: true, from: 2 })).toBeNull();
  });
  it('a label and its value read the same in one cell or in two', () => {
    expect(rowLines(table, 3, 4)).toEqual(['A : 12.5']);
  });
});
