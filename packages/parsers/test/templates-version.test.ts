/**
 * Every proposal in the message decision log names TEMPLATES_VERSION (UX_PLAN U2). This test
 * fails when TEMPLATES or TWINS change without a new version: bump TEMPLATES_VERSION and add the
 * new version with the hash the failure prints.
 */
import { describe, expect, it } from 'vitest';
import { TEMPLATES, TEMPLATES_VERSION, TWINS } from '../src/index';

const KNOWN: Record<string, string> = {
  '2026-12-21.1': '1668fe0563077',
};

function templatesHash(): string {
  const shape = {
    templates: TEMPLATES.map((t) => ({
      id: t.id,
      sender: `${t.sender.source}/${t.sender.flags}`,
      kind: t.kind,
      tz: t.tz,
      cur: t.cur ?? null,
      hint: t.hint ?? null,
      re: t.re,
    })),
    twins: TWINS,
  };
  return cyrb53(JSON.stringify(shape));
}

/** A 53-bit string hash (cyrb53) as hex: enough to notice any change, with no Node types. */
function cyrb53(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

describe('TEMPLATES_VERSION', () => {
  it('names the current templates (bump it when they change)', () => {
    expect(
      { version: TEMPLATES_VERSION, hash: templatesHash() },
      'TEMPLATES or TWINS changed: bump TEMPLATES_VERSION and add it to KNOWN with this hash',
    ).toEqual({ version: TEMPLATES_VERSION, hash: KNOWN[TEMPLATES_VERSION] });
  });
});
