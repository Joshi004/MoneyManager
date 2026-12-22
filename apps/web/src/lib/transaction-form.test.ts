import { describe, expect, it } from 'vitest';
import { accountName, detailsSummary } from './transaction-form';

describe('detailsSummary', () => {
  it("lists what's filled in", () => {
    expect(detailsSummary({ merchant: 'Swiggy', note: '', labelCount: 1 })).toBe(
      'Swiggy · 1 label',
    );
    expect(
      detailsSummary({ merchant: ' Swiggy ', note: 'Dinner', labelCount: 2, time: '21:05' }),
    ).toBe('Swiggy · Dinner · 2 labels · at 21:05');
  });
  it('shortens a long note', () => {
    expect(
      detailsSummary({
        merchant: null,
        note: 'Birthday dinner with the whole team',
        labelCount: 0,
      }),
    ).toBe('Birthday dinner with th…');
  });
  it('says what the section holds when empty', () => {
    expect(detailsSummary({ merchant: '', note: ' ', labelCount: 0 })).toBe(
      'Add merchant, note, labels',
    );
    expect(detailsSummary({ merchant: '', note: '', labelCount: 0, merchantWord: 'payer' })).toBe(
      'Add payer, note, labels',
    );
    expect(detailsSummary({ merchant: null, note: '', labelCount: 0, merchantWord: null })).toBe(
      'Add note, labels',
    );
  });
});

describe('accountName', () => {
  it('adds the last 4 digits when there are any', () => {
    expect(accountName({ name: 'HDFC Savings', last4: '4321' })).toBe('HDFC Savings ··4321');
    expect(accountName({ name: 'Cash', last4: null })).toBe('Cash');
  });
});
