/**
 * One masked message per built-in template (made by scripts/sms/make-fixtures.ts: digits replaced
 * by unrelated ones, free text by made-up text). Each must still be read by its template, with
 * the fields it was made with, and by no other template.
 */
import { describe, expect, it } from 'vitest';
import { TEMPLATES, parse } from '../src/index';
import fixtures from './fixtures.json';

describe('built-in templates (masked fixtures)', () => {
  it('has a fixture for every template', () => {
    const covered = new Set(fixtures.map((f) => f.template));
    expect(TEMPLATES.filter((t) => !covered.has(t.id)).map((t) => t.id)).toEqual([]);
  });

  it.each(fixtures)('$template', (f) => {
    const p = parse({ text: f.text, sender: f.sender });
    expect(p).not.toBeNull();
    expect(p!.template).toBe(f.template);
    expect(p!.overlaps).toBeNull();
    expect({
      kind: p!.kind,
      currency: p!.currency,
      amount: p!.amount,
      last4: p!.last4,
      to4: p!.to4,
      merchant: p!.merchant,
      party: p!.party,
      date: p!.when?.date ?? null,
      time: p!.when?.time ?? null,
      instant: p!.when?.instant ?? null,
    }).toEqual(f.expect);
    // The text alone is enough: a paste has no sender.
    expect(parse({ text: f.text })?.template).toBe(f.template);
  });
});
