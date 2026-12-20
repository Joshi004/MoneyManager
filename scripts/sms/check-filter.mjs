#!/usr/bin/env node
// Test the iPhone Shortcut's SMS filter (scripts/sms/shortcut-filter.regex) against exported
// messages (export-messages.mjs) and pasted samples. Private data stays in data/ (R10).
//
// The Shortcut runs the regex with Match Text on the message text; a match means "send this
// message to the app". A message is sent only if it contains a generic money word (debit,
// credit, paid, sent, received, card, a/c, account…; SPEC v0.25) and none of the drop phrases:
// one-time codes (OTPs), future debits ("will be debited/deducted/charged", "will auto-debit")
// and mandate messages ("mandated by RBI" in real alerts is kept). It never checks senders,
// bank names, amounts or currencies. The server sorts what arrives. The regex runs in ICU on the iPhone and in JavaScript here,
// so it must stay within the syntax both share (lookarounds, classes, \b; no possessive
// quantifiers or atomic groups). Leading inline flags such as (?is) become JavaScript flags.
//
// data/sms/labels.json marks the messages reviewed as real transactions ("transaction") or
// not ("other"); a filter must never drop a transaction.
//
// Usage: node scripts/sms/check-filter.mjs [--show dropped|sent|all] [--sender <regex>]
//          [--regex <file>] [--in <jsonl>]... [--save] [--diff]
//   --show    list the dropped and/or sent messages, grouped by template
//   --sender  only list messages whose sender matches this regex (counts cover everything)
//   --in      message files (default data/sms/messages.jsonl and data/samples/sms/*.jsonl)
//   --save    record every verdict as reviewed in data/sms/baseline.json
//   --diff    list messages whose verdict changed since --save, and new dropped messages

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const REPO = resolve(dirname(new URL(import.meta.url).pathname), '../..');
const SAMPLES = resolve(REPO, 'data/samples/sms');
const LABELS = resolve(REPO, 'data/sms/labels.json');
const BASELINE = resolve(REPO, 'data/sms/baseline.json');

const { values: args } = parseArgs({
  options: {
    show: { type: 'string', default: '' },
    sender: { type: 'string' },
    regex: { type: 'string', default: resolve(REPO, 'scripts/sms/shortcut-filter.regex') },
    in: { type: 'string', multiple: true },
    save: { type: 'boolean', default: false },
    diff: { type: 'boolean', default: false },
  },
});

const source = readFileSync(args.regex, 'utf8').trim();
const [, inline = ''] = source.match(/^\(\?([a-z]+)\)/) ?? [];
const filter = new RegExp(source.replace(/^\(\?[a-z]+\)/, ''), inline);

const files = args.in ?? [
  resolve(REPO, 'data/sms/messages.jsonl'),
  ...(existsSync(SAMPLES)
    ? readdirSync(SAMPLES)
        .filter((f) => f.endsWith('.jsonl'))
        .map((f) => resolve(SAMPLES, f))
    : []),
];
const messages = files
  .flatMap((f) =>
    readFileSync(f, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line)),
  )
  .filter((m) => !m.from_me);
const labels = existsSync(LABELS) ? JSON.parse(readFileSync(LABELS, 'utf8')) : {};

/** Sender ID without the operator prefix and category suffix: JM-HDFCBK-S → HDFCBK. */
const core = (h) => h.replace(/^[A-Z]{2}-/, '').replace(/-[STPG]$/, '');
const personal = (h) => /@/.test(h) || /^\+?\d{9,}$/.test(h.replace(/[\s-]/g, ''));
const shape = (t) =>
  t
    .replace(/\s+/g, ' ')
    .replace(/[A-Z]+\d+[A-Z\d]*|\d+([.,:/-]\d+)*/g, '9')
    .split(' ')
    .slice(0, 4)
    .join(' ');
const oneLine = (t, n) => t.replace(/\s+/g, ' ').slice(0, n);
const senderFilter = args.sender ? new RegExp(args.sender, 'i') : null;

const verdicts = {};
const groups = { sent: new Map(), dropped: new Map() };
const lostTransactions = [];
let sent = 0;
let personalSent = 0;
for (const m of messages) {
  const send = filter.test(m.text);
  verdicts[m.id] = send ? 'sent' : 'dropped';
  if (send) sent += 1;
  if (!send && labels[m.id] === 'transaction') lostTransactions.push(m);
  if (personal(m.handle)) {
    if (send) personalSent += 1;
    continue; // personal conversations are counted, never listed
  }
  if (senderFilter && !senderFilter.test(m.handle)) continue;
  const group = groups[send ? 'sent' : 'dropped'];
  const key = `${core(m.handle)} | ${shape(m.text)}`;
  const g = group.get(key) ?? { count: 0, example: m.text };
  g.count += 1;
  group.set(key, g);
}

const labelled = Object.values(labels).filter((v) => v === 'transaction').length;
console.log(`${messages.length} received messages from ${files.length} file(s)`);
console.log(
  `  sent ${sent} (${personalSent} from personal numbers), dropped ${messages.length - sent}`,
);
console.log(
  `  labelled transactions dropped: ${lostTransactions.length} of ${labelled} (must be 0)`,
);
for (const m of lostTransactions) console.log(`    ${m.handle} | ${oneLine(m.text, 160)}`);

for (const which of ['dropped', 'sent']) {
  if (args.show !== which && args.show !== 'all') continue;
  const list = [...groups[which].entries()].sort((a, b) => b[1].count - a[1].count);
  const total = list.reduce((s, [, g]) => s + g.count, 0);
  console.log(`\n=== ${which.toUpperCase()}: ${total} messages, ${list.length} templates`);
  for (const [key, g] of list) console.log(`[${g.count}] ${key}\n      ${oneLine(g.example, 200)}`);
}

if (args.diff) {
  if (!existsSync(BASELINE)) {
    console.log('\nNo data/sms/baseline.json yet: run with --save once the lists look right.');
  } else {
    const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
    const byId = new Map(messages.map((m) => [String(m.id), m]));
    const changed = Object.entries(verdicts).filter(
      ([id, v]) => baseline[id] && baseline[id] !== v,
    );
    const fresh = Object.entries(verdicts).filter(([id]) => !baseline[id]);
    const freshDropped = fresh.filter(([, v]) => v === 'dropped');
    console.log(
      `\n=== Since --save: ${changed.length} changed; ${fresh.length} new ` +
        `(${freshDropped.length} dropped, listed below)`,
    );
    for (const [id, v] of [...changed, ...freshDropped]) {
      const m = byId.get(id);
      const text = personal(m.handle) ? '(personal, not shown)' : oneLine(m.text, 160);
      console.log(
        `${baseline[id] ? `${baseline[id]} → ${v}` : `new, ${v}`}  ${m.handle} | ${text}`,
      );
    }
  }
}

if (args.save) {
  writeFileSync(BASELINE, JSON.stringify(verdicts) + '\n');
  console.log(`\nSaved ${Object.keys(verdicts).length} verdicts to ${BASELINE}`);
}
