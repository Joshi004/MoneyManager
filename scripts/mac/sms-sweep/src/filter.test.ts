/** The sweep uses the Shortcut's own filter file (SPEC §6.7). Synthetic messages only. */
import { describe, expect, it } from 'vitest';
import { compileFilter, loadFilter } from './filter';

describe('the phone filter', () => {
  const filter = loadFilter();

  it("turns the file's (?is) into JavaScript flags", () => {
    expect(filter.flags).toContain('i');
    expect(filter.flags).toContain('s');
    expect(compileFilter('(?i)abc\n').flags).toBe('i');
  });

  it('passes money messages and drops codes, future debits and chatter', () => {
    expect(filter.test('Rs.250.00 debited from a/c **1234 on 20-12-26 to VPA shop@upi')).toBe(true);
    expect(filter.test('Your card ending 5678 was used for AED 12.00 at CAFE')).toBe(true);
    expect(filter.test('482913 is your OTP to log in. Do not share it.')).toBe(false);
    expect(filter.test('Rs.499 will be debited on 25-12 for your plan')).toBe(false);
    expect(filter.test('See you at 7 tonight?')).toBe(false);
  });
});
