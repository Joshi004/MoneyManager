import { describe, expect, it } from 'vitest';
import {
  AED_USD_PEG,
  applyRate,
  baseAmounts,
  convert,
  crossRate,
  daysBetween,
  decimalToScaled,
  divRound,
  foreignSide,
  impliedRate,
  isRateFresh,
  monthEndQuotes,
  parseFrankfurter,
  parseFrankfurterSeries,
  parseJsDelivr,
  scaledToDecimal,
  USD_RATE,
} from './fx';

// Synthetic rates per USD.
const rates = {
  INR: decimalToScaled('92.26054089'),
  AED: decimalToScaled(AED_USD_PEG),
  JPY: decimalToScaled('150'),
  KWD: decimalToScaled('0.307'),
};

describe('decimalToScaled / scaledToDecimal', () => {
  it('scales exactly by 10^10', () => {
    expect(decimalToScaled('92.26054089')).toBe(922_605_408_900);
    expect(decimalToScaled(3.6725)).toBe(36_725_000_000);
    expect(decimalToScaled('1')).toBe(USD_RATE);
  });

  it('handles exponent notation', () => {
    expect(decimalToScaled(1e-7)).toBe(1000);
    expect(decimalToScaled('1.5E+3')).toBe(15_000_000_000_000);
    expect(decimalToScaled('2.5e-1')).toBe(2_500_000_000);
  });

  it('rounds digits beyond 10 decimals half up', () => {
    expect(decimalToScaled('0.00000000005')).toBe(1);
    expect(decimalToScaled('0.00000000014')).toBe(1);
    expect(decimalToScaled('1.23456789015')).toBe(12_345_678_902);
  });

  it('rejects zero, negatives and junk', () => {
    expect(() => decimalToScaled('0')).toThrow();
    expect(() => decimalToScaled('-1')).toThrow();
    expect(() => decimalToScaled('abc')).toThrow();
    expect(() => decimalToScaled('')).toThrow();
  });

  it('formats back without trailing zeros, optionally rounded', () => {
    expect(scaledToDecimal(922_605_408_900)).toBe('92.26054089');
    expect(scaledToDecimal(USD_RATE)).toBe('1');
    expect(scaledToDecimal(1000)).toBe('0.0000001');
    expect(scaledToDecimal(922_605_408_900, 2)).toBe('92.26');
    expect(scaledToDecimal(227_150_000_000, 2)).toBe('22.72');
  });
});

describe('divRound (half away from zero)', () => {
  it('rounds .5 away from zero in both directions', () => {
    expect(divRound(5n, 2n)).toBe(3n);
    expect(divRound(-5n, 2n)).toBe(-3n);
    expect(divRound(7n, 3n)).toBe(2n);
    expect(divRound(-7n, 3n)).toBe(-2n);
    expect(divRound(5n, -2n)).toBe(-3n);
  });
});

describe('convert', () => {
  it('leaves the same currency unchanged', () => {
    expect(convert(12345, 'INR', 'INR', {})).toBe(12345);
  });

  it('converts USD → INR with known rates', () => {
    // 20.00 USD × 92.26054089 = 1845.2108178 → ₹1,845.21
    expect(convert(20_00, 'USD', 'INR', rates)).toBe(1845_21);
  });

  it('crosses via USD: AED → INR', () => {
    // 1000 AED ÷ 3.6725 × 92.26054089 = 25,121.99... → ₹25,122.00 (2,512,200 paise after rounding)
    expect(convert(1000_00, 'AED', 'INR', rates)).toBe(2_512_200);
    expect(convert(2_512_200, 'INR', 'AED', rates)).toBe(1000_00);
  });

  it('respects minor units: JPY (0 digits) and KWD (3 digits)', () => {
    // 10.00 USD → ¥1,500 (minor = 1500)
    expect(convert(10_00, 'USD', 'JPY', rates)).toBe(1500);
    // ¥1,500 → 3.070 KWD (minor = 3070)
    expect(convert(1500, 'JPY', 'KWD', rates)).toBe(3070);
  });

  it('rounds half away from zero, including negative amounts', () => {
    const r = { XAA: decimalToScaled('2') }; // 1 USD = 2 XAA
    expect(convert(1, 'XAA', 'USD', r)).toBe(1); // 0.5 cent → 1
    expect(convert(-1, 'XAA', 'USD', r)).toBe(-1); // −0.5 cent → −1
    expect(convert(3, 'XAA', 'USD', r)).toBe(2); // 1.5 → 2
    expect(convert(-3, 'XAA', 'USD', r)).toBe(-2);
  });

  it('returns null when a rate is missing', () => {
    expect(convert(100, 'EUR', 'INR', rates)).toBeNull();
  });
});

describe('cross and implied rates', () => {
  it('computes 1 from = x to', () => {
    expect(scaledToDecimal(crossRate('USD', 'INR', rates)!)).toBe('92.26054089');
    expect(scaledToDecimal(crossRate('AED', 'INR', rates)!, 4)).toBe('25.122');
    expect(crossRate('EUR', 'INR', rates)).toBeNull();
  });

  it('applies a cross rate to an amount', () => {
    const r = crossRate('USD', 'INR', rates)!;
    expect(applyRate(20_00, 'USD', 'INR', r)).toBe(1845_21);
    expect(applyRate(20_00, 'INR', 'INR', 123)).toBe(20_00);
  });

  it('derives the rate obtained in a transfer', () => {
    // AED 1,000 sent, ₹22,715 received → 1 AED = ₹22.715
    expect(scaledToDecimal(impliedRate(1000_00, 'AED', 22_715_00, 'INR'))).toBe('22.715');
    // ¥15,000 → $100 → 1 JPY = 0.0066666667 USD
    expect(scaledToDecimal(impliedRate(15000, 'JPY', 100_00, 'USD'))).toBe('0.0066666667');
    expect(() => impliedRate(0, 'AED', 1, 'INR')).toThrow();
  });
});

describe('freshness', () => {
  it('uses a rate up to 7 days old', () => {
    expect(isRateFresh('2026-12-17', '2026-12-18')).toBe(true);
    expect(isRateFresh('2026-12-11', '2026-12-18')).toBe(true);
    expect(isRateFresh('2026-12-10', '2026-12-18')).toBe(false);
    expect(daysBetween('2026-12-10', '2026-12-17')).toBe(7);
  });
});

describe('foreignSide / baseAmounts', () => {
  const aedRate = crossRate('AED', 'INR', rates)!; // 1 AED = 25.1219988809 INR

  it('finds the side that needs a rate', () => {
    expect(foreignSide('INR', null, 'INR')).toBeNull();
    expect(foreignSide('INR', 'INR', 'INR')).toBeNull();
    expect(foreignSide('AED', 'INR', 'INR')).toBe('AED');
    expect(foreignSide('INR', 'AED', 'INR')).toBe('AED');
  });

  it('keeps base-currency amounts as they are', () => {
    expect(
      baseAmounts({ currency: 'INR', amount: 450_00, counterAmount: null }, 'INR', null),
    ).toEqual({
      baseAmount: 450_00,
      counterBaseAmount: null,
    });
  });

  it("converts the foreign side at the transaction's rate", () => {
    expect(
      baseAmounts({ currency: 'AED', amount: 1000_00, counterAmount: null }, 'INR', aedRate),
    ).toEqual({
      baseAmount: 25_122_00,
      counterBaseAmount: null,
    });
    // AED → INR transfer: sent side at the rate, received side exact.
    expect(
      baseAmounts(
        { currency: 'AED', amount: 1000_00, counterCurrency: 'INR', counterAmount: 23_000_00 },
        'INR',
        aedRate,
      ),
    ).toEqual({ baseAmount: 25_122_00, counterBaseAmount: 23_000_00 });
    // INR → AED transfer: the received side is the foreign one.
    expect(
      baseAmounts(
        { currency: 'INR', amount: 25_000_00, counterCurrency: 'AED', counterAmount: 1000_00 },
        'INR',
        aedRate,
      ),
    ).toEqual({ baseAmount: 25_000_00, counterBaseAmount: 25_122_00 });
  });

  it('leaves the base amount empty without a rate', () => {
    expect(
      baseAmounts({ currency: 'AED', amount: 1_00, counterAmount: null }, 'INR', null).baseAmount,
    ).toBeNull();
  });

  it('converts the other side of a foreign-to-foreign transfer through per-USD rates', () => {
    const t = { currency: 'AED', amount: 3672_50, counterCurrency: 'USD', counterAmount: 1000_00 };
    expect(baseAmounts(t, 'INR', aedRate, rates).counterBaseAmount).toBe(92_260_54);
    // USD is implicit, but INR (the base) still needs its rate.
    expect(baseAmounts(t, 'INR', aedRate, {}).counterBaseAmount).toBeNull();
    expect(
      baseAmounts({ ...t, counterCurrency: 'EUR' }, 'INR', aedRate, rates).counterBaseAmount,
    ).toBeNull();
  });
});

describe('parsers', () => {
  it('reads the jsDelivr file for its own date, ignoring USD and unknown codes', () => {
    const json = { date: '2026-12-17', usd: { inr: 92.26054089, aed: 3.6725, eur: 'x' } };
    expect(parseJsDelivr(json, ['INR', 'AED', 'USD', 'EUR', 'GBP'])).toEqual([
      { date: '2026-12-17', currency: 'INR', rateScaled: 922_605_408_900, source: 'jsdelivr' },
      { date: '2026-12-17', currency: 'AED', rateScaled: 36_725_000_000, source: 'jsdelivr' },
    ]);
    expect(() => parseJsDelivr({ usd: {} }, ['INR'])).toThrow();
  });

  it('reads a Frankfurter day and derives AED from the peg', () => {
    const json = { amount: 1, base: 'USD', date: '2020-06-05', rates: { INR: 75.578 } };
    expect(parseFrankfurter(json, ['INR', 'AED'])).toEqual([
      { date: '2020-06-05', currency: 'INR', rateScaled: 755_780_000_000, source: 'frankfurter' },
      { date: '2020-06-05', currency: 'AED', rateScaled: 36_725_000_000, source: 'peg' },
    ]);
  });

  it('reads a Frankfurter range', () => {
    const json = {
      base: 'USD',
      start_date: '2020-06-01',
      end_date: '2020-06-02',
      rates: { '2020-06-01': { INR: 75.513 }, '2020-06-02': { INR: 75.21 } },
    };
    expect(parseFrankfurter(json, ['INR']).map((q) => [q.date, q.rateScaled])).toEqual([
      ['2020-06-01', 755_130_000_000],
      ['2020-06-02', 752_100_000_000],
    ]);
    expect(() => parseFrankfurter({}, ['INR'])).toThrow();
  });
});

describe('Frankfurter time series and month-end quotes', () => {
  it('parses a v2 array and a v1 range; AED from the peg; picks the last working day', () => {
    const v2 = [
      { date: '2019-01-30', base: 'USD', quote: 'INR', rate: 71.1 },
      { date: '2019-01-31', base: 'USD', quote: 'INR', rate: 71.2 },
      { date: '2019-02-28', base: 'USD', quote: 'INR', rate: 71.5 },
      { date: '2019-03-01', base: 'USD', quote: 'INR', rate: 69 },
    ];
    const quotes = parseFrankfurterSeries(v2, ['INR', 'AED', 'USD']);
    expect(quotes.filter((q) => q.currency === 'AED').every((q) => q.source === 'peg')).toBe(true);
    const v1 = parseFrankfurterSeries({ rates: { '2019-01-31': { INR: 71.2 } } }, ['INR']);
    expect(v1).toEqual([
      { date: '2019-01-31', currency: 'INR', rateScaled: 712_000_000_000, source: 'frankfurter' },
    ]);
    const ends = monthEndQuotes(quotes, ['2019-01', '2019-02', '2019-04']);
    expect(ends.get('2019-01')!.get('INR')!.date).toBe('2019-01-31');
    expect(ends.get('2019-02')!.get('INR')!.rateScaled).toBe(715_000_000_000);
    expect(ends.get('2019-02')!.get('AED')!.rateScaled).toBe(36_725_000_000);
    expect(ends.get('2019-04')!.size).toBe(0);
    expect(() => parseFrankfurterSeries([{ date: 'x' }], ['INR'])).toThrow();
  });
});
