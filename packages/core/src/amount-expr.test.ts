import { describe, expect, it } from 'vitest';
import { evaluateAmount } from './amount-expr';
import { parseAmount } from './money';

const ok = (minor: number, isExpression = true) => ({ ok: true, minor, isExpression });
const err = (error: string) => ({ ok: false, error });

describe('evaluateAmount', () => {
  it('equals parseAmount for a plain amount', () => {
    for (const text of ['450', '1,234.50', '1,23,456.50', '0.5', '12.', '+20', '  7 ']) {
      const plain = parseAmount(text, 'INR');
      expect(evaluateAmount(text, 'INR')).toEqual({ ...plain, isExpression: false });
    }
    expect(evaluateAmount('12.345', 'INR')).toEqual(parseAmount('12.345', 'INR'));
    expect(evaluateAmount('0', 'INR')).toEqual(parseAmount('0', 'INR'));
    expect(evaluateAmount('0', 'INR', { allowZero: true })).toEqual(ok(0, false));
  });

  it('adds and subtracts', () => {
    expect(evaluateAmount('120+45', 'INR')).toEqual(ok(16500));
    expect(evaluateAmount('1,200 + 3,450.50', 'INR')).toEqual(ok(465050));
    expect(evaluateAmount('500-120.25', 'INR')).toEqual(ok(37975));
    expect(evaluateAmount('500−120', 'INR')).toEqual(ok(38000));
  });

  it('multiplies and divides before adding, left to right', () => {
    expect(evaluateAmount('10+2×3', 'INR')).toEqual(ok(1600));
    expect(evaluateAmount('10+2*3', 'INR')).toEqual(ok(1600));
    expect(evaluateAmount('100÷4×3', 'INR')).toEqual(ok(7500));
    expect(evaluateAmount('100/4/5', 'INR')).toEqual(ok(500));
    expect(evaluateAmount('20-6÷3', 'INR')).toEqual(ok(1800));
  });

  it('accepts factors with more decimals than the currency', () => {
    expect(evaluateAmount('1000×1.075', 'INR')).toEqual(ok(107500));
    expect(evaluateAmount('1,23,456.50×2', 'INR')).toEqual(ok(24691300));
  });

  it('rounds once, half away from zero, to the currency', () => {
    expect(evaluateAmount('10/3', 'INR')).toEqual(ok(333));
    expect(evaluateAmount('0.05÷2', 'INR')).toEqual(ok(3));
    expect(evaluateAmount('-0.05÷2', 'INR', { allowNegative: true })).toEqual(ok(-3));
    // Exact maths: 1/3 + 1/3 + 1/3 is 1, not 0.99.
    expect(evaluateAmount('1/3+1/3+1/3', 'INR')).toEqual(ok(100));
  });

  it('uses the currency decimals: JPY none, BHD three', () => {
    expect(evaluateAmount('100/3', 'JPY')).toEqual(ok(33));
    expect(evaluateAmount('50/4', 'JPY')).toEqual(ok(13));
    expect(evaluateAmount('1.5+1', 'JPY')).toEqual(err('JPY has no decimal places'));
    expect(evaluateAmount('1.005/2', 'BHD')).toEqual(ok(503));
    expect(evaluateAmount('1.234+1', 'BHD')).toEqual(ok(2234));
  });

  it('checks each amount like parseAmount', () => {
    expect(evaluateAmount('12.345+1', 'INR')).toEqual(err('INR allows at most 2 decimal places'));
  });

  it('ignores a trailing operator while typing', () => {
    expect(evaluateAmount('120+', 'INR')).toEqual(ok(12000, false));
    expect(evaluateAmount('120+45×', 'INR')).toEqual(ok(16500));
  });

  it('explains what is wrong', () => {
    expect(evaluateAmount('', 'INR')).toEqual(err('Enter an amount'));
    expect(evaluateAmount('  ', 'INR')).toEqual(err('Enter an amount'));
    expect(evaluateAmount('+', 'INR')).toEqual(err('Enter an amount'));
    expect(evaluateAmount('10/0', 'INR')).toEqual(err("Can't divide by 0"));
    expect(evaluateAmount('10/0.0', 'INR')).toEqual(err("Can't divide by 0"));
    expect(evaluateAmount('1++2', 'INR')).toEqual(err('Enter a valid sum, e.g. 120+45'));
    expect(evaluateAmount('1×+2', 'INR')).toEqual(err('Enter a valid sum, e.g. 120+45'));
    expect(evaluateAmount('1.2.3+1', 'INR')).toEqual(err('Enter a valid number, e.g. 1,234.50'));
    expect(evaluateAmount('2×1.2.3', 'INR')).toEqual(err('Enter a valid sum, e.g. 120+45'));
    expect(evaluateAmount('12a+3', 'INR')).toEqual(err('Enter a valid sum, e.g. 120+45'));
    expect(evaluateAmount('(1+2)', 'INR')).toEqual(err('Enter a valid sum, e.g. 120+45'));
  });

  it('refuses a leading minus unless negatives are allowed', () => {
    expect(evaluateAmount('-5+2', 'INR')).toEqual(err('Enter a positive amount'));
    expect(evaluateAmount('-5+2', 'INR', { allowNegative: true })).toEqual(ok(-300));
    expect(evaluateAmount('-5', 'INR', { allowNegative: true })).toEqual(ok(-500, false));
  });

  it('refuses a result of zero or below', () => {
    expect(evaluateAmount('10-20', 'INR')).toEqual(err('Amount must be more than zero'));
    expect(evaluateAmount('10-10', 'INR')).toEqual(err('Amount must be more than zero'));
    expect(evaluateAmount('10-10', 'INR', { allowZero: true })).toEqual(ok(0));
    expect(evaluateAmount('0×5', 'INR')).toEqual(err('Amount must be more than zero'));
  });

  it('refuses a result beyond a safe integer', () => {
    expect(evaluateAmount('90071992547409×10', 'INR')).toEqual(err('Amount is too large'));
    expect(evaluateAmount('99999999999999999999+1', 'INR')).toEqual(err('Amount is too large'));
  });
});
