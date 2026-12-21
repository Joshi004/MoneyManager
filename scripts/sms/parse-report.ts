// Measure the SMS parser (packages/parsers) on exported messages: how many labelled transactions
// the templates parse, what they extract, how messages group into inbox items, how often a type
// and category can be suggested and, with --accounts, how messages match the owner's accounts.
// Private data stays in data/ (R10); messages from personal numbers are counted, never printed.
//
// Usage: pnpm sms:report [--owner-names "Name,Other spelling"] [--accounts <json>]
//          [--show unparsed|items|unlabelled] [--template <id>] [--limit <n>] [--in <jsonl>]...
//   --owner-names  names on your own accounts: a transfer to or from them is a transfer
//   --accounts     accounts as `wrangler d1 execute … --json` prints them (SELECT * FROM accounts):
//                  report which account digits in the messages match none of them
//   --show         unparsed: labelled transactions no template parses
//                  items: the suggested inbox items, one line each
//                  unlabelled: bank messages not yet in data/sms/labels.json
//   --template     only list items or messages from this template
//   --in           message files (default data/sms/messages.jsonl and data/samples/sms/*.jsonl)

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  currencyDigits,
  eventTime,
  group,
  matchAccount,
  parse,
  side,
  suggest,
  type Group,
  type MatchAccount,
  type Parsed,
  type Row,
} from '../../packages/parsers/src/index';

interface Exported {
  id: number | string;
  time: string;
  from_me: boolean;
  handle: string;
  text: string;
}
type Msg = Exported & { receivedAt: string };

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SAMPLES = resolve(REPO, 'data/samples/sms');
const LABELS = resolve(REPO, 'data/sms/labels.json');

const { values: args } = parseArgs({
  options: {
    'owner-names': { type: 'string', default: process.env.SMS_OWNER_NAMES ?? '' },
    accounts: { type: 'string' },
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
const received: Msg[] = files
  .flatMap((f) =>
    readFileSync(f, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Exported),
  )
  .filter((m) => !m.from_me && m.text)
  .map((m) => ({ ...m, receivedAt: m.time }));
const labels: Record<string, string> = existsSync(LABELS)
  ? JSON.parse(readFileSync(LABELS, 'utf8'))
  : {};
const labelOf = (m: Msg) => labels[String(m.id)];

const personal = (m: Msg) => /^\+?\d{6,}$/.test(m.handle ?? '') || (m.handle ?? '').includes('@');
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const pct = (a: number, b: number) => `${((100 * a) / Math.max(b, 1)).toFixed(0)}%`;
const count = <T>(list: T[], key: (x: T) => string) =>
  list.reduce<Record<string, number>>(
    (acc, x) => ((acc[key(x)] = (acc[key(x)] ?? 0) + 1), acc),
    {},
  );
const top = (counts: Record<string, number>, n = 99) =>
  Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k, v]) => `${k} ${v}`)
    .join(', ');
const parseMsg = (m: Msg, withSender = true) =>
  parse({ text: m.text, sender: withSender ? m.handle : null });

// Coverage.
const txs = received.filter((m) => labelOf(m) === 'transaction');
const all = txs.map((m) => ({ m, p: parseMsg(m) }));
const rows = all.filter((r): r is Row<Msg> => r.p !== null);
const others = received.filter((m) => labelOf(m) === 'other');
const falseHits = others.filter((m) => parseMsg(m, false));
const unlabelled = received.filter((m) => !labelOf(m) && !personal(m));
console.log(
  `Labelled transactions: ${txs.length}; parsed: ${rows.length} (${pct(rows.length, txs.length)})`,
);
console.log(`  matched by more than one template: ${rows.filter((r) => r.p.overlaps).length}`);
console.log(
  `  template matches on the ${others.length} messages labelled "other", sender ignored: ${falseHits.length}` +
    (falseHits.some(personal)
      ? ` (${falseHits.filter(personal).length} from personal numbers)`
      : ''),
);
if (unlabelled.length)
  console.log(
    `  unlabelled messages from non-personal senders: ${unlabelled.length}; parsed: ${unlabelled.filter((m) => parseMsg(m)).length}`,
  );

// Fields.
const has = (f: (p: Parsed) => unknown) => pct(rows.filter((r) => f(r.p)).length, rows.length);
console.log('\nFields:');
console.log(
  `  amount ${has((p) => (p.amount ?? 0) > 0)}, account digits ${has((p) => p.last4)}, ` +
    `date printed ${has((p) => p.when)}, time printed ${has((p) => p.when?.time)}`,
);
const spends = rows.filter((r) => ['card_spend', 'wallet_spend'].includes(r.p.kind));
console.log(
  `  merchant on card and wallet spends: ${pct(spends.filter((r) => r.p.merchant).length, spends.length)} of ${spends.length}`,
);
console.log(
  `  no account digits: ${top(
    count(
      rows.filter((r) => !r.p.last4),
      (r) => r.p.template,
    ),
  )}`,
);
console.log(`  currencies: ${top(count(rows, (r) => r.p.currency))}`);

// Time zones: arrival minus printed time should be minutes, never hours.
const delays: Record<string, number[]> = {};
for (const r of rows)
  if (r.p.when?.instant && r.m.time)
    (delays[`${r.p.tz} ${r.p.institution}`] ??= []).push(
      (Date.parse(r.m.time) - Date.parse(r.p.when.instant)) / 60000,
    );
console.log('\nArrival minus printed time, minutes (median; share within 10 min):');
for (const [k, v] of Object.entries(delays).sort()) {
  v.sort((a, b) => a - b);
  const median = v[Math.floor(v.length / 2)]!.toFixed(1);
  console.log(
    `  ${k.padEnd(16)} ${median.padStart(6)}  ${pct(v.filter((x) => x >= -1 && x <= 10).length, v.length)} of ${v.length}`,
  );
}

// Grouping.
const groups = group(rows);
const head = (g: Group<Msg>) => g.rows[0]!;
const items = groups.filter((g) => (!g.pair || side(head(g).p) === 'out') && !g.paidBy);
const resent = groups.filter((g) => {
  const f = g.rows.map((r) => r.p.fingerprint).filter(Boolean);
  return f.length > new Set(f).size;
}).length;
const merged = groups.filter((g) => g.rows.length > 1).length;
const pairs = groups.filter((g) => g.pair && side(head(g).p) === 'out');
console.log(`\nInbox items: ${items.length} from ${rows.length} messages`);
console.log(`  merged: twins ${merged - resent}, re-sent alerts ${resent}`);
console.log(
  `  own-account pairs: ${pairs.length} (${top(
    count(pairs, (g) => `${head(g).p.template} → ${head(g.pair!).p.template}`),
    6,
  )})`,
);
console.log(`  FASTag top-ups merged with their payment: ${groups.filter((g) => g.paidBy).length}`);
console.log(`  refunds linked to the spend they undo: ${groups.filter((g) => g.reverses).length}`);

// Suggestions.
const own4 = new Set(rows.map((r) => r.p.last4).filter((d): d is string => Boolean(d)));
const first = (g: Group<Msg>, field: 'merchant' | 'party' | 'info') =>
  g.rows.map((r) => r.p[field]).find(Boolean) ?? null;
const suggested = new Map<Group<Msg>, { type: string; category?: string | null; why?: string }>();
for (const g of items) {
  if (g.pair) {
    const kinds = [head(g).p.kind, head(g.pair).p.kind];
    const type = kinds.includes('mf_buy')
      ? 'investment'
      : kinds.includes('mf_sell')
        ? 'redemption'
        : 'transfer';
    suggested.set(g, { type, why: 'matched with the other side' });
  } else if (g.paidFor) {
    suggested.set(g, {
      type: 'expense',
      category: 'Transport › Parking & tolls',
      why: 'FASTag top-up',
    });
  } else {
    const p = { ...head(g).p, merchant: first(g, 'merchant'), party: first(g, 'party') };
    suggested.set(g, suggest(p, { ownerNames, own4 }));
  }
}
const sOf = (g: Group<Msg>) => suggested.get(g)!;
console.log(`\nSuggested type: ${top(count(items, (g) => sOf(g).type))}`);
const needCategory = items
  .filter((g) => ['expense', 'income', 'refund'].includes(sOf(g).type))
  .sort((a, b) => eventTime(head(a)) - eventTime(head(b)));
const payee = (g: Group<Msg>) => {
  const k = (first(g, 'merchant') ?? first(g, 'party') ?? '').toLowerCase().replace(/[^a-z]/g, '');
  return k.length >= 3 ? k : null;
};
const seen = new Set<string>();
let byRule = 0;
let byEither = 0;
let noPayee = 0;
for (const g of needCategory) {
  const k = payee(g);
  byRule += Number(Boolean(sOf(g).category));
  byEither += Number(Boolean(sOf(g).category || (k && seen.has(k))));
  noPayee += Number(!k);
  if (k) seen.add(k);
}
console.log(`Category for ${needCategory.length} expenses, incomes and refunds:`);
console.log(
  `  keyword rules ${pct(byRule, needCategory.length)}; rules or merchant memory ${pct(byEither, needCategory.length)}; no payee in the SMS ${pct(noPayee, needCategory.length)}`,
);
if (!ownerNames.length)
  console.log('  (pass --owner-names to turn transfers to your own name into transfers)');

// Account matching against an exported account list.
if (args.accounts) {
  const raw = JSON.parse(readFileSync(args.accounts, 'utf8'));
  const list: Record<string, unknown>[] = Array.isArray(raw) ? (raw[0]?.results ?? raw) : [];
  const accounts: MatchAccount[] = list.map((a) => ({
    id: String(a.id ?? a.name),
    name: String(a.name),
    type: a.type as MatchAccount['type'],
    institution: (a.institution as string | null) ?? null,
    last4: (a.last4 as string | null) ?? null,
    cards: JSON.parse(String(a.cards_json ?? '[]')),
    status: (a.status as MatchAccount['status']) ?? 'active',
  }));
  const results = rows.map((r) => ({ r, match: matchAccount(r.p, accounts) }));
  const nameOf = new Map(accounts.map((a) => [a.id, a.name]));
  console.log('\nAccount matching:');
  console.log(
    `  matched ${results.filter((x) => x.match.accountId).length} of ${rows.length}; ` +
      `by account: ${top(
        count(
          results.filter((x) => x.match.accountId),
          (x) => nameOf.get(x.match.accountId!)!,
        ),
      )}`,
  );
  console.log(
    `  not your account: ${top(
      count(
        results.filter((x) => x.match.flag === 'not_yours'),
        (x) => `${x.r.p.institution} ··${x.match.digits}`,
      ),
    )}`,
  );
  console.log(
    `  card is closed: ${top(
      count(
        results.filter((x) => x.match.flag === 'card_closed'),
        (x) => `${x.r.p.institution} ··${x.match.digits}`,
      ),
    )}`,
  );
  console.log(
    `  no account (no digits, funds, FASTag, ties): ${top(
      count(
        results.filter((x) => !x.match.accountId && !x.match.flag),
        (x) => x.r.p.template,
      ),
    )}`,
  );
}

// Listings.
if (args.show === 'unparsed') {
  console.log('\nUnparsed labelled transactions:');
  for (const r of all.filter((x) => !x.p).slice(0, limit))
    console.log(
      `  ${r.m.handle} | ${personal(r.m) ? '(personal number: not shown)' : oneLine(r.m.text).slice(0, 200)}`,
    );
}
if (args.show === 'unlabelled') {
  console.log('\nUnlabelled messages (non-personal senders):');
  for (const m of unlabelled.slice(0, limit))
    console.log(
      `  ${parseMsg(m)?.template ?? '—'} | ${m.handle} | ${oneLine(m.text).slice(0, 180)}`,
    );
}
if (args.show === 'items') {
  console.log(
    '\nItems (date time zone | type · category | account → account | amount | payee | templates):',
  );
  const fmtAcct = (p: Parsed) => `${p.institution} ${p.last4 ?? ''}`.trim();
  const list = items.filter((g) => !args.template || head(g).p.template === args.template);
  for (const g of list.slice(-limit)) {
    const p = head(g).p;
    const s = sOf(g);
    const when = p.when
      ? `${p.when.date} ${p.when.time ?? ''} ${p.tz}`
      : `${head(g).m.time ?? ''} arrival`;
    const digits = currencyDigits(p.currency);
    const amount = `${p.currency} ${((p.amount ?? 0) / 10 ** digits).toFixed(digits)}`;
    const to = g.pair ? ` → ${fmtAcct(head(g.pair).p)}` : '';
    const templates = [...g.rows, ...(g.pair?.rows ?? [])].map((r) => r.p.template).join('+');
    console.log(
      `  ${when.trim()} | ${s.type}${s.category ? ` · ${s.category}` : ''}${s.why ? ` (${s.why})` : ''}` +
        ` | ${fmtAcct(p)}${to} | ${amount} | ${first(g, 'merchant') ?? first(g, 'party') ?? first(g, 'info') ?? ''} | ${templates}`,
    );
  }
}
