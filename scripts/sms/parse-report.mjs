#!/usr/bin/env node
// Measure the SMS parser prototype (scripts/sms/parser/) on exported messages: how many
// labelled transactions the templates parse, what they extract, how messages group into inbox
// items, and how often a type and category can be suggested. Private data stays in data/
// (R10); messages from personal numbers are counted, never printed.
//
// Usage: node scripts/sms/parse-report.mjs [--owner-names "Name,Other spelling"]
//          [--show unparsed|items|unlabelled] [--template <id>] [--limit <n>] [--in <jsonl>]...
//   --owner-names  names on your own accounts: a transfer to or from them is a transfer
//                  (or set SMS_OWNER_NAMES)
//   --show         unparsed: labelled transactions no template parses
//                  items: the suggested inbox items, one line each
//                  unlabelled: bank messages not yet in data/sms/labels.json
//   --template     only list items or messages from this template
//   --in           message files (default data/sms/messages.jsonl and data/samples/sms/*.jsonl)

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { parse } from './parser/parse.mjs';
import { eventTime, group, side } from './parser/group.mjs';
import { suggest } from './parser/suggest.mjs';

const REPO = resolve(dirname(new URL(import.meta.url).pathname), '../..');
const SAMPLES = resolve(REPO, 'data/samples/sms');
const LABELS = resolve(REPO, 'data/sms/labels.json');

const { values: args } = parseArgs({
  options: {
    'owner-names': { type: 'string', default: process.env.SMS_OWNER_NAMES ?? '' },
    show: { type: 'string', default: '' },
    template: { type: 'string' },
    limit: { type: 'string', default: '40' },
    in: { type: 'string', multiple: true },
  },
});
const ownerNames = args['owner-names']
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const limit = Number(args.limit);

const files = args.in ?? [
  resolve(REPO, 'data/sms/messages.jsonl'),
  ...(existsSync(SAMPLES)
    ? readdirSync(SAMPLES)
        .filter((f) => f.endsWith('.jsonl'))
        .map((f) => resolve(SAMPLES, f))
    : []),
];
const received = files
  .flatMap((f) =>
    readFileSync(f, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line)),
  )
  .filter((m) => !m.from_me && m.text);
const labels = existsSync(LABELS) ? JSON.parse(readFileSync(LABELS, 'utf8')) : {};

const personal = (m) => /^\+?\d{6,}$/.test(m.handle ?? '') || (m.handle ?? '').includes('@');
const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
const pct = (a, b) => `${((100 * a) / Math.max(b, 1)).toFixed(0)}%`;
const count = (list, key) =>
  list.reduce((acc, x) => ((acc[key(x)] = (acc[key(x)] ?? 0) + 1), acc), {});
const top = (counts, n = 99) =>
  Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k, v]) => `${k} ${v}`)
    .join(', ');

// Coverage.
const txs = received.filter((m) => labels[m.id] === 'transaction');
const rows = txs.map((m) => ({ m, p: parse(m) }));
const parsed = rows.filter((r) => r.p);
const others = received.filter((m) => labels[m.id] === 'other');
const falseHits = others.filter((m) => parse({ ...m, handle: '' }));
const unlabelled = received.filter((m) => !labels[m.id] && !personal(m));
console.log(
  `Labelled transactions: ${txs.length}; parsed: ${parsed.length} (${pct(parsed.length, txs.length)})`,
);
console.log(`  matched by more than one template: ${parsed.filter((r) => r.p.overlaps).length}`);
console.log(
  `  template matches on the ${others.length} messages labelled "other", sender ignored: ${falseHits.length}` +
    (falseHits.some(personal)
      ? ` (${falseHits.filter(personal).length} from personal numbers)`
      : ''),
);
if (unlabelled.length)
  console.log(
    `  unlabelled messages from non-personal senders: ${unlabelled.length}; parsed: ${unlabelled.filter((m) => parse(m)).length}`,
  );

// Fields.
const has = (f) => pct(parsed.filter((r) => f(r.p)).length, parsed.length);
console.log('\nFields:');
console.log(
  `  amount ${has((p) => p.amount > 0)}, account digits ${has((p) => p.last4)}, ` +
    `date printed ${has((p) => p.when)}, time printed ${has((p) => p.when?.time)}`,
);
const spends = parsed.filter((r) => ['card_spend', 'wallet_spend'].includes(r.p.kind));
console.log(
  `  merchant on card and wallet spends: ${pct(spends.filter((r) => r.p.merchant).length, spends.length)} of ${spends.length}`,
);
console.log(
  `  no account digits: ${top(
    count(
      parsed.filter((r) => !r.p.last4),
      (r) => r.p.template,
    ),
  )}`,
);
console.log(`  currencies: ${top(count(parsed, (r) => r.p.currency))}`);

// Time zones: arrival minus printed time should be minutes, never hours.
const delays = {};
for (const r of parsed)
  if (r.p.when?.instant && r.m.time)
    (delays[`${r.p.tz} ${r.p.institution}`] ??= []).push(
      (Date.parse(r.m.time) - Date.parse(r.p.when.instant)) / 60000,
    );
console.log('\nArrival minus printed time, minutes (median; share within 10 min):');
for (const [k, v] of Object.entries(delays).sort()) {
  v.sort((a, b) => a - b);
  const median = v[Math.floor(v.length / 2)].toFixed(1);
  console.log(
    `  ${k.padEnd(16)} ${median.padStart(6)}  ${pct(v.filter((x) => x >= -1 && x <= 10).length, v.length)} of ${v.length}`,
  );
}

// Grouping.
const groups = group(rows);
const items = groups.filter((g) => (!g.pair || side(g.rows[0].p) === 'out') && !g.paidBy);
const resent = groups.filter((g) => {
  const f = g.rows.map((r) => r.p.fingerprint).filter(Boolean);
  return f.length > new Set(f).size;
}).length;
const merged = groups.filter((g) => g.rows.length > 1).length;
const pairs = groups.filter((g) => g.pair && side(g.rows[0].p) === 'out');
console.log(`\nInbox items: ${items.length} from ${parsed.length} messages`);
console.log(`  merged: twins ${merged - resent}, re-sent alerts ${resent}`);
console.log(
  `  own-account pairs: ${pairs.length} (${top(
    count(pairs, (g) => `${g.rows[0].p.template} → ${g.pair.rows[0].p.template}`),
    6,
  )})`,
);
console.log(`  FASTag top-ups merged with their payment: ${groups.filter((g) => g.paidBy).length}`);
console.log(`  refunds linked to the spend they undo: ${groups.filter((g) => g.reverses).length}`);

// Suggestions.
const own4 = new Set(parsed.map((r) => r.p.last4).filter(Boolean));
const first = (g, field) => g.rows.map((r) => r.p[field]).find(Boolean) ?? null;
for (const g of items) {
  if (g.pair) {
    const kinds = [g.rows[0].p.kind, g.pair.rows[0].p.kind];
    const type = kinds.includes('mf_buy')
      ? 'investment'
      : kinds.includes('mf_sell')
        ? 'redemption'
        : 'transfer';
    g.s = { type, why: 'matched with the other side' };
  } else if (g.paidFor) {
    g.s = { type: 'expense', category: 'Transport › Parking & tolls', why: 'FASTag top-up' };
  } else {
    const p = { ...g.rows[0].p, merchant: first(g, 'merchant'), party: first(g, 'party') };
    g.s = suggest(p, { ownerNames, own4 });
  }
}
console.log(`\nSuggested type: ${top(count(items, (g) => g.s.type))}`);
const needCategory = items
  .filter((g) => ['expense', 'income', 'refund'].includes(g.s.type))
  .sort((a, b) => eventTime(a.rows[0]) - eventTime(b.rows[0]));
const payee = (g) => {
  const k = (first(g, 'merchant') ?? first(g, 'party') ?? '').toLowerCase().replace(/[^a-z]/g, '');
  return k.length >= 3 ? k : null;
};
const seen = new Set();
let byRule = 0;
let byEither = 0;
let noPayee = 0;
for (const g of needCategory) {
  const k = payee(g);
  byRule += Boolean(g.s.category);
  byEither += Boolean(g.s.category || (k && seen.has(k)));
  noPayee += !k;
  if (k) seen.add(k);
}
console.log(`Category for ${needCategory.length} expenses, incomes and refunds:`);
console.log(
  `  keyword rules ${pct(byRule, needCategory.length)}; rules or merchant memory ${pct(byEither, needCategory.length)}; no payee in the SMS ${pct(noPayee, needCategory.length)}`,
);
if (!ownerNames.length)
  console.log('  (pass --owner-names to turn transfers to your own name into transfers)');

// Listings.
const pick = (list) => (args.template ? list.filter((x) => x.template === args.template) : list);
if (args.show === 'unparsed') {
  console.log('\nUnparsed labelled transactions:');
  for (const r of rows.filter((r) => !r.p).slice(0, limit))
    console.log(
      `  ${r.m.handle} | ${personal(r.m) ? '(personal number: not shown)' : oneLine(r.m.text).slice(0, 200)}`,
    );
}
if (args.show === 'unlabelled') {
  console.log('\nUnlabelled messages (non-personal senders):');
  for (const m of unlabelled.slice(0, limit))
    console.log(`  ${parse(m)?.template ?? '—'} | ${m.handle} | ${oneLine(m.text).slice(0, 180)}`);
}
if (args.show === 'items') {
  console.log(
    '\nItems (date time zone | type · category | account → account | amount | payee | templates):',
  );
  const fmtAcct = (p) => `${p.institution} ${p.last4 ?? ''}`.trim();
  const list = pick(items.map((g) => ({ g, template: g.rows[0].p.template })));
  for (const { g } of list.slice(-limit)) {
    const p = g.rows[0].p;
    const when = p.when
      ? `${p.when.date} ${p.when.time ?? ''} ${p.tz}`
      : `${g.rows[0].m.time ?? ''} arrival`;
    const digits = new Intl.NumberFormat('en', {
      style: 'currency',
      currency: p.currency,
    }).resolvedOptions().maximumFractionDigits;
    const amount = `${p.currency} ${(p.amount / 10 ** digits).toFixed(digits)}`;
    const to = g.pair ? ` → ${fmtAcct(g.pair.rows[0].p)}` : '';
    const templates = [...g.rows, ...(g.pair?.rows ?? [])].map((r) => r.p.template).join('+');
    console.log(
      `  ${when.trim()} | ${g.s.type}${g.s.category ? ` · ${g.s.category}` : ''}${g.s.why ? ` (${g.s.why})` : ''}` +
        ` | ${fmtAcct(p)}${to} | ${amount} | ${first(g, 'merchant') ?? first(g, 'party') ?? first(g, 'info') ?? ''} | ${templates}`,
    );
  }
}
