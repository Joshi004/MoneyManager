import { decimalToScaled } from '@mm/core';

export type ParsedRate = { ok: true; scaled: number } | { ok: false; error: string };

/**
 * A rate typed by the owner, "1 foreign = x base", as a scaled integer (10¹⁰, see core fx.ts).
 * Grouping commas and surrounding spaces are ignored.
 */
export function parseRate(text: string): ParsedRate {
  try {
    const scaled = decimalToScaled(text.replace(/,/g, '').trim());
    return scaled > 0 ? { ok: true, scaled } : { ok: false, error: 'Enter a rate above 0' };
  } catch {
    return { ok: false, error: 'Enter a number, e.g. 23.28' };
  }
}
