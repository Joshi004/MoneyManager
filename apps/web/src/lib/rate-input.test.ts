import { describe, expect, it } from 'vitest';
import { parseRate } from './rate-input';

describe('parseRate', () => {
  it('scales a typed rate by 10¹⁰', () => {
    expect(parseRate('23.28')).toEqual({ ok: true, scaled: 232_800_000_000 });
    expect(parseRate(' 1,085.5 ')).toEqual({ ok: true, scaled: 10_855_000_000_000 });
  });

  it('refuses zero and text', () => {
    expect(parseRate('0').ok).toBe(false);
    expect(parseRate('abc').ok).toBe(false);
    expect(parseRate('').ok).toBe(false);
  });
});
