import { describe, expect, it } from 'vitest';
import { coveredGap, entryReason, gapNote } from './covered-gap';

// SPEC §6.4, v0.58. ₹300 went missing in December; the app has ₹5,000 at its end, the bank ₹4,700.
const reset = (effect: number, over: Record<string, unknown> = {}) => ({
  id: 'reset',
  date: '2027-01-05',
  effect,
  note: 'Bank app',
  locked: false,
  ...over,
});
const december = (over: Partial<Parameters<typeof coveredGap>[0]> = {}) =>
  coveredGap({
    accountId: 'a',
    gap: 300_00,
    ledger: 5_000_00,
    actual: 4_700_00,
    later: [reset(-300_00)],
    ...over,
  });

describe('coveredGap', () => {
  it('names the later entry that holds exactly the gap', () => {
    expect(december()).toEqual({
      accountId: 'a',
      entry: { ...reset(-300_00), monthEnd: false },
      remaining: 0,
    });
  });

  it('a larger entry keeps the rest; more money than expected works the same way', () => {
    expect(december({ later: [reset(-400_00)] })!.remaining).toBe(-100_00);
    expect(december({ gap: -300_00, actual: 5_300_00, later: [reset(450_00)] })!.remaining).toBe(
      150_00,
    );
  });

  it('an entry that is smaller, or of the other sign, is named but can’t be split', () => {
    expect(december({ later: [reset(-100_00)] })).toMatchObject({ remaining: null });
    expect(december({ later: [reset(200_00)] })).toMatchObject({ remaining: null });
  });

  it('nothing covers it: no gap, no later entry, or a start already corrected to the balance', () => {
    expect(december({ gap: 0, actual: 5_000_00 })).toBeNull();
    expect(december({ later: [] })).toBeNull();
    // The reset came after December's balance: the ₹300 it recorded are January's own.
    expect(december({ ledger: 4_700_00 })).toBeNull();
  });

  it('takes the first entry after the month: a later one only covers what came after it', () => {
    const later = [reset(-50_00, { id: 'second', date: '2027-01-20' }), reset(-300_00)];
    expect(december({ later })!.entry.id).toBe('reset');
  });

  it('a gap recorded at January’s close covers December too, unless the start itself is off', () => {
    const note = gapNote(true, 'January 2027', 'Cash');
    const later = [reset(-300_00, { note, date: '2027-01-31' })];
    expect(december({ later })).toMatchObject({ entry: { monthEnd: true }, remaining: 0 });
    // An imported account whose start was never corrected: the ledger says nothing about December.
    expect(december({ later, ledger: -1_000_00 })).toBeNull();
    // A reset leaves no difference behind, so with an earlier gap open it includes both.
    expect(december({ ledger: 5_200_00 })).toMatchObject({ remaining: null });
  });

  it('says when the entry’s month is locked', () => {
    expect(december({ later: [reset(-300_00, { locked: true })] })!.entry.locked).toBe(true);
  });
});

describe('the notes', () => {
  it('keeps the reason of the entry, without a close’s own words', () => {
    expect(gapNote(true, 'December 2026', 'Cash')).toBe('Month-end gap, December 2026: Cash');
    expect(gapNote(false, 'December 2026')).toBe('Month-end value, December 2026');
    expect(entryReason({ note: 'Cash: lunch', monthEnd: false })).toBe('Cash: lunch');
    expect(entryReason({ note: gapNote(true, 'January 2027', 'a: b'), monthEnd: true })).toBe(
      'a: b',
    );
    expect(entryReason({ note: gapNote(true, 'January 2027'), monthEnd: true })).toBeNull();
  });
});
