import { describe, expect, it } from 'vitest';
import { DomainError } from './errors';
import { positionFromTrades, type TradeInput } from './investments';
import {
  bookedProfitAffected,
  formatPrice,
  holdingChange,
  manualTradeRow,
  parsePrice,
  parseRatioNote,
  ratioAdjustment,
  ratioNote,
  validateInstrument,
} from './portfolio-edit';
import { ManualTradeSchema } from './schemas';

// Synthetic data only. Amounts in paise, quantities × 1000, prices × 10⁴.

let seq = 0;
const trade = (p: Partial<TradeInput> & Pick<TradeInput, 'kind' | 'date'>): TradeInput => ({
  id: `t${String(++seq).padStart(3, '0')}`,
  adjustmentKind: null,
  quantity: 10_000,
  price: null,
  amount: 1_000_00,
  charges: null,
  ...p,
});
const FOLIO = '01900000-0000-7000-8000-0000000000f1';
const EQUITY = { type: 'equity', currency: 'INR' } as const;
const FUND = { type: 'mf', currency: 'INR' } as const;

describe('parsePrice / formatPrice', () => {
  it('parses up to four decimals into × 10⁴', () => {
    expect(parsePrice('1234.5')).toEqual({ ok: true, price: 12_345_000 });
    expect(parsePrice('1,234.5678')).toEqual({ ok: true, price: 12_345_678 });
    expect(parsePrice('.5')).toEqual({ ok: true, price: 5_000 });
  });
  it('rejects bad text, too many decimals and zero', () => {
    expect(parsePrice('')).toMatchObject({ ok: false, error: 'Enter a price' });
    expect(parsePrice('abc')).toMatchObject({ ok: false });
    expect(parsePrice('1.23456')).toMatchObject({ ok: false, error: 'At most 4 decimals' });
    expect(parsePrice('0')).toMatchObject({ ok: false, error: 'Enter a price above zero' });
  });
  it('formats with two to four decimals', () => {
    expect(formatPrice(12_345_000)).toBe('1234.50');
    expect(formatPrice(12_345_678)).toBe('1234.5678');
    expect(formatPrice(1_000_000)).toBe('100.00');
    expect(formatPrice(1_234_560)).toBe('123.456');
    expect(parsePrice(formatPrice(9_876_543))).toEqual({ ok: true, price: 9_876_543 });
  });
});

describe('ratioAdjustment', () => {
  const lots = [
    trade({ kind: 'buy', date: '2024-01-10', quantity: 7_000, amount: 700_00 }),
    trade({ kind: 'buy', date: '2024-03-01', quantity: 3_000, amount: 300_00 }),
  ];
  it('a split 1 → 5 of the units held before the date', () => {
    expect(ratioAdjustment(lots, '2024-03-01', 'split', 1, 5, 'equity')).toEqual({
      held: 7_000,
      quantity: 28_000,
    });
  });
  it('a bonus 1 : 1 doubles; 1 : 2 drops the fraction of a share', () => {
    expect(ratioAdjustment(lots, '2024-06-01', 'bonus', 1, 1, 'equity').quantity).toBe(10_000);
    // 7 shares, 1 bonus for every 2 held → 3 (3.5 floored)
    expect(ratioAdjustment(lots, '2024-02-01', 'bonus', 1, 2, 'equity').quantity).toBe(3_000);
  });
  it('a reverse split lowers the quantity; fund units keep three decimals', () => {
    expect(ratioAdjustment(lots, '2024-06-01', 'split', 3, 1, 'equity').quantity).toBe(-7_000);
    expect(ratioAdjustment(lots, '2024-06-01', 'split', 3, 1, 'mf').quantity).toBe(-6_667);
  });
  it('refuses when nothing was held, or when the ratio changes nothing', () => {
    expect(() => ratioAdjustment(lots, '2024-01-10', 'split', 1, 2, 'equity')).toThrow(
      'Nothing was held before 2024-01-10',
    );
    expect(() => ratioAdjustment(lots, '2024-06-01', 'split', 2, 2, 'equity')).toThrow(
      'That ratio changes nothing',
    );
  });
});

describe('manualTradeRow', () => {
  const held = [trade({ kind: 'opening', date: '2024-01-01', quantity: 10_000, amount: 1_500_00 })];

  it('an opening position: amount = quantity × price', () => {
    const input = ManualTradeSchema.parse({
      kind: 'opening',
      folioId: FOLIO,
      date: '2024-01-01',
      quantity: 12_500,
      price: 1_234_500,
    });
    expect(manualTradeRow(input, [], FUND)).toEqual({
      kind: 'opening',
      adjustmentKind: null,
      quantity: 12_500,
      price: 1_234_500,
      amount: 1_543_13, // 12.5 × 123.45 = 1543.125 → 1543.13
      notes: null,
    });
  });

  it('a split keeps the cost, doubles the units and halves the average', () => {
    const input = ManualTradeSchema.parse({
      kind: 'split',
      folioId: FOLIO,
      date: '2024-05-01',
      ratioFrom: 1,
      ratioTo: 2,
    });
    const row = manualTradeRow(input, held, EQUITY);
    expect(row).toMatchObject({
      kind: 'adjustment',
      adjustmentKind: 'split',
      quantity: 10_000,
      amount: 0,
      notes: 'Split 1 → 2',
    });
    const p = positionFromTrades([...held, trade({ ...row, date: '2024-05-01', charges: null })]);
    expect(p).toMatchObject({ quantity: 20_000, cost: 1_500_00 });
  });

  it('a correction needs a change and a note', () => {
    const empty = ManualTradeSchema.safeParse({
      kind: 'correction',
      folioId: FOLIO,
      date: '2024-05-01',
      quantity: 0,
      amount: 0,
      notes: '',
    });
    expect(empty.success).toBe(false);
    const zero = ManualTradeSchema.parse({
      kind: 'correction',
      folioId: FOLIO,
      date: '2024-05-01',
      quantity: 0,
      amount: 0,
      notes: 'Nothing',
    });
    expect(() => manualTradeRow(zero, held, EQUITY)).toThrow(DomainError);
    const fix = ManualTradeSchema.parse({
      kind: 'correction',
      folioId: FOLIO,
      date: '2024-05-01',
      quantity: -1_000,
      amount: -150_00,
      notes: 'Broker statement shows 9',
    });
    expect(manualTradeRow(fix, held, EQUITY)).toMatchObject({
      adjustmentKind: 'correction',
      quantity: -1_000,
      amount: -150_00,
    });
  });
});

describe('set a holding (Phase 8.6)', () => {
  const lots = [
    trade({ kind: 'buy', date: '2024-01-10', quantity: 10_000, amount: 1_000_00 }),
    trade({ kind: 'buy', date: '2024-03-10', quantity: 5_000, amount: 600_00 }),
  ];

  it('records the change from the trades up to the date, with the target in the note', () => {
    const input = ManualTradeSchema.parse({
      kind: 'set',
      folioId: FOLIO,
      date: '2024-02-01',
      quantity: 12_000,
      cost: 1_250_00,
      notes: 'From Kite',
    });
    // On 2024-02-01 only the first lot counts: 10 shares, ₹1,000.
    expect(manualTradeRow(input, lots, EQUITY)).toEqual({
      kind: 'adjustment',
      adjustmentKind: 'correction',
      quantity: 2_000,
      amount: 250_00,
      price: null,
      notes: 'Set to 12, cost 1250.00 · From Kite',
    });
  });

  it('includes trades on the date itself, and can lower both figures', () => {
    expect(holdingChange(lots, '2024-03-10', 14_000, 1_500_00)).toEqual({
      quantity: -1_000,
      amount: -100_00,
    });
  });

  it('refuses no change, and a cost with nothing held', () => {
    expect(() => holdingChange(lots, '2024-03-10', 15_000, 1_600_00)).toThrow(
      'already has this quantity and cost',
    );
    expect(() => holdingChange(lots, '2024-03-10', 0, 1_00)).toThrow('the cost must be 0');
    expect(holdingChange(lots, '2024-03-10', 0, 0)).toEqual({
      quantity: -15_000,
      amount: -1_600_00,
    });
  });

  it('rejects a negative target in the schema', () => {
    const base = { kind: 'set', folioId: FOLIO, date: '2024-01-01' };
    expect(ManualTradeSchema.safeParse({ ...base, quantity: -1, cost: 0 }).success).toBe(false);
    expect(ManualTradeSchema.safeParse({ ...base, quantity: 1, cost: -1 }).success).toBe(false);
  });

  it('a correction marked as a demerger is stored as one', () => {
    const input = ManualTradeSchema.parse({
      kind: 'correction',
      folioId: FOLIO,
      date: '2025-12-05',
      quantity: 0,
      amount: -1_889_56,
      demerger: true,
      notes: 'Demerger',
    });
    expect(manualTradeRow(input, lots, EQUITY).adjustmentKind).toBe('demerger');
  });
});

describe('bookedProfitAffected', () => {
  const buy = trade({ kind: 'buy', date: '2024-01-05', quantity: 10_000, amount: 1_000_00 });
  const pending = trade({ kind: 'buy', date: '2024-01-20', quantity: null, amount: 2_000_00 });
  const sell = trade({ kind: 'sell', date: '2024-03-10', quantity: 5_000, amount: 700_00 });

  it('entering units before a sell in a locked month changes its booked profit', () => {
    const before = [buy, pending, sell];
    const after = [buy, { ...pending, quantity: 10_000 }, sell];
    expect(bookedProfitAffected(before, after, ['2024-01', '2024-03'])).toBe('2024-03');
  });
  it('allowed when no locked month has a sell after the change', () => {
    const before = [buy, pending, sell];
    const after = [buy, { ...pending, quantity: 10_000 }, sell];
    // The buy's own month is locked, but no sell there; March is open.
    expect(bookedProfitAffected(before, after, ['2024-01', '2024-02'])).toBeNull();
    expect(
      bookedProfitAffected([buy, pending], [buy, { ...pending, quantity: 1 }], ['2024-01']),
    ).toBeNull();
  });
  it('a change after the locked sell leaves it alone', () => {
    const later = trade({
      kind: 'adjustment',
      adjustmentKind: 'split',
      date: '2024-04-01',
      quantity: 5_000,
      amount: 0,
    });
    expect(bookedProfitAffected([buy, sell], [buy, sell, later], ['2024-03'])).toBeNull();
  });
});

describe('validateInstrument', () => {
  it('equity needs a symbol and a listed sector; a fund needs a code and a category', () => {
    expect(() =>
      validateInstrument({ type: 'equity', symbol: null, amfiCode: null, sector: 'Bank' }),
    ).toThrow('Enter the NSE symbol');
    expect(() =>
      validateInstrument({ type: 'equity', symbol: 'ALPHA', amfiCode: null, sector: 'Gaming' }),
    ).toThrow('Choose a sector');
    expect(() =>
      validateInstrument({ type: 'mf', symbol: null, amfiCode: null, sector: 'Flexi Cap' }),
    ).toThrow('Enter the AMFI scheme code');
    expect(() =>
      validateInstrument({ type: 'mf', symbol: null, amfiCode: '100001', sector: null }),
    ).toThrow('Enter the fund category');
    expect(() =>
      validateInstrument({ type: 'mf', symbol: null, amfiCode: '100001', sector: 'Small Cap' }),
    ).not.toThrow();
  });
});

describe('ratioNote / parseRatioNote', () => {
  it("round-trips the ratio and the owner's note", () => {
    expect(ratioNote('split', 1, 5, null)).toBe('Split 1 → 5');
    expect(ratioNote('bonus', 1, 2, 'AGM')).toBe('Bonus 1 : 2 · AGM');
    expect(parseRatioNote('Bonus 1 : 2 · AGM')).toEqual({ ratioFrom: 1, ratioTo: 2, note: 'AGM' });
    expect(parseRatioNote('Split 1 → 5')).toEqual({ ratioFrom: 1, ratioTo: 5, note: '' });
    expect(parseRatioNote('typed by hand')).toBeNull();
  });
});
