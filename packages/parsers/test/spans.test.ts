/**
 * Capture spans (UX_PLAN U2): where each field was found, as offsets into the raw text, for the
 * message decision log. Synthetic messages in the built-in formats.
 */
import { describe, expect, it } from 'vitest';
import { matchAll, normalize, parse } from '../src/index';
import fixtures from './fixtures.json';

const slice = (text: string, field: string) => {
  const p = parse({ text })!;
  const s = p.spans.find((x) => x.field === field);
  return s ? text.slice(s.start, s.end) : undefined;
};

describe('normalize', () => {
  it('collapses whitespace like the templates expect and maps back to the raw text', () => {
    const raw = '  Spent\n\nRs.852  On\tCard ';
    const { text, at } = normalize(raw);
    expect(text).toBe(raw.replace(/\s+/g, ' ').trim());
    expect(at).toHaveLength(text.length);
    for (let i = 0; i < text.length; i++) {
      if (text[i] !== ' ') expect(raw[at[i]!]).toBe(text[i]);
    }
  });
});

describe('spans', () => {
  it('point at the amount, card digits, merchant and time in a card spend', () => {
    const text = 'Spent Rs.852 On HDFC Bank Card 8065 At SAMPLE SHOP On 2025-05-25:17:29:21';
    expect(slice(text, 'amount')).toBe('852');
    expect(slice(text, 'last4')).toBe('8065');
    expect(slice(text, 'merchant')).toBe('SAMPLE SHOP');
    expect(slice(text, 'when')).toMatch(/^2025-05-25/);
  });

  it('use raw offsets when line breaks and double spaces were collapsed', () => {
    const text = 'Spent Rs.852 On HDFC Bank Card 8065\n\nAt SAMPLE  SHOP On 2025-05-25:17:29:21';
    expect(slice(text, 'amount')).toBe('852');
    expect(slice(text, 'merchant')).toBe('SAMPLE  SHOP');
    expect(slice(text, 'last4')).toBe('8065');
  });

  it('match every captured field of every fixture, sorted by position', () => {
    for (const f of fixtures as { text: string; sender: string }[]) {
      const hit = matchAll({ text: f.text, sender: f.sender })[0]!;
      for (const s of hit.spans) {
        const raw = f.text.slice(s.start, s.end).replace(/\s+/g, ' ');
        expect(raw, `${f.text} · ${s.field}`).toBe(hit.g[s.field]);
      }
      const starts = hit.spans.map((s) => s.start);
      expect(starts).toEqual([...starts].sort((a, b) => a - b));
      expect(hit.spans.length).toBeGreaterThan(0);
    }
  });
});
