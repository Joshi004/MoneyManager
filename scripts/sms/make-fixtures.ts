// Make the committed test fixtures for packages/parsers (R10: committed fixtures are synthetic or
// fully masked). For each template it takes one labelled message from the private history, keeps
// only the part the template reads, replaces every digit outside the printed date and time
// (amounts, account and card digits, references, balances, folios), replaces the merchant,
// payee, note and vehicle with made-up text, and keeps the result only if the same template
// still reads it the same way. Read the output by hand before committing it.
//
// Usage: pnpm --filter @mm/parsers fixtures   → packages/parsers/test/fixtures.json

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEMPLATES, parse, senderCore } from '../../packages/parsers/src/index';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = resolve(REPO, 'packages/parsers/test/fixtures.json');
const SAMPLES = resolve(REPO, 'data/samples/sms');
const files = [
  resolve(REPO, 'data/sms/messages.jsonl'),
  ...(existsSync(SAMPLES)
    ? readdirSync(SAMPLES)
        .filter((f) => f.endsWith('.jsonl'))
        .map((f) => resolve(SAMPLES, f))
    : []),
];

interface Exported {
  id: number | string;
  from_me: boolean;
  handle: string;
  text: string;
}
const labels: Record<string, string> = JSON.parse(
  readFileSync(resolve(REPO, 'data/sms/labels.json'), 'utf8'),
);
const messages = files
  .flatMap((f) =>
    readFileSync(f, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Exported),
  )
  .filter((m) => !m.from_me && m.text && labels[String(m.id)] === 'transaction');

// Made-up text for the free-text fields; one-word versions for templates that read one word.
const TEXTS: Record<string, string>[] = [
  {
    merchant: 'SAMPLE SHOP',
    party: 'A PAYEE',
    info: 'SAMPLE NOTE',
    vehicle: 'ZZ99ZZ9999',
    fund: 'Sample Index Fund Direct Growth',
  },
  {
    merchant: 'SAMPLESHOP',
    party: 'APAYEE',
    info: 'SAMPLENOTE',
    vehicle: 'ZZ99ZZ9999',
    fund: 'Sample Index Fund Direct Growth',
  },
  // Templates whose field is fixed wording ("Annual Pass", "NACH Returning charges"): digits only.
  { vehicle: 'ZZ99ZZ9999', fund: 'Sample Index Fund Direct Growth' },
];
/**
 * Replacement digits that don't depend on the original ones (a seeded generator per template),
 * so nothing about the real amounts or account digits can be worked back from a fixture.
 */
function digitSource(seed: string) {
  let x = [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 2166136261);
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return String((x >>> 16) % 10);
  };
}
/** Reference-like text outside the template's fields that still needs hiding. */
const SCRUB: [RegExp, string][] = [[/URN No\. \S+/, 'URN No. SAMPLE-URN-0000']];

function mask(text: string, re: RegExp, TEXT: Record<string, string>, seed: string): string | null {
  const m = re.exec(text);
  if (!m?.indices?.groups) return null;
  const spans = m.indices.groups;
  const when = spans.when;
  const nextDigit = digitSource(seed);
  const chars = [...m[0]];
  for (let i = 0; i < chars.length; i++) {
    if (when && i >= when[0] && i < when[1]) continue;
    if (/\d/.test(chars[i]!)) chars[i] = nextDigit();
  }
  let out = chars.join('');
  const named = Object.entries(spans)
    .filter(([name, span]) => span && TEXT[name])
    .sort((a, b) => b[1]![0] - a[1]![0]);
  for (const [name, span] of named) out = out.slice(0, span![0]) + TEXT[name] + out.slice(span![1]);
  for (const [pattern, replacement] of SCRUB) out = out.replace(pattern, replacement);
  return out;
}

const fixtures = [];
const missing = [];
for (const tpl of TEMPLATES) {
  const re = new RegExp(tpl.re, 'sd');
  let made = null;
  for (const m of messages) {
    const text = m.text.replace(/\s+/g, ' ').trim();
    const original = parse({ text, sender: m.handle });
    if (original?.template !== tpl.id) continue;
    const sender = senderCore(m.handle) || null;
    let masked: string | null = null;
    let p = null;
    for (const texts of TEXTS) {
      masked = mask(text, re, texts, tpl.id);
      p = masked ? parse({ text: masked, sender }) : null;
      if (p && p.template === tpl.id && !p.overlaps) break;
      p = null;
    }
    if (!p || !masked) {
      continue;
    }
    made = {
      template: tpl.id,
      sender,
      text: masked,
      expect: {
        kind: p.kind,
        currency: p.currency,
        amount: p.amount,
        last4: p.last4,
        to4: p.to4,
        merchant: p.merchant,
        party: p.party,
        date: p.when?.date ?? null,
        time: p.when?.time ?? null,
        instant: p.when?.instant ?? null,
      },
    };
    break;
  }
  if (made) fixtures.push(made);
  else missing.push(tpl.id);
}
writeFileSync(OUT, JSON.stringify(fixtures, null, 2) + '\n');
console.log(`${fixtures.length} fixtures written to ${OUT}`);
if (missing.length) console.log(`No masked message for: ${missing.join(', ')}`);
