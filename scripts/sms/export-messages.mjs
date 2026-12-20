#!/usr/bin/env node
// Export messages from the Mac Messages database (~/Library/Messages/chat.db) to a JSONL
// file in data/ (git-ignored, R10). Used to study real bank messages and tune the iPhone
// Shortcut filter and the parser templates. Reads the database read-only.
//
// No filtering by sender, direction or chat: every message with text is exported (received
// and sent, one-to-one and group, SMS, iMessage and RCS). Reactions (tapbacks) and system
// entries such as group renames are not messages and are left out. Filters come later, in
// the analysis.
//
// The process running this needs Full Disk Access (System Settings → Privacy & Security →
// Full Disk Access → add the terminal app you run it from, then quit and reopen that app).
//
// Usage: node scripts/sms/export-messages.mjs [--since YYYY-MM-DD] [--out <file>] [--db <file>]
//   --since  only messages on or after this date, local time (default: all history)
//   --out    output file (default data/sms/messages.jsonl)
//   --db     database to read (default ~/Library/Messages/chat.db)
//
// Each line: {"id","time","from_me","group","handle","service","text"}
//   time    when it was received (or sent, if from_me), UTC ISO 8601
//   handle  the other party: the sender of a received message, the recipient of a sent one
//           (empty for messages you sent to a group)
//   group   true when the chat has more than one other participant

import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { DatabaseSync } from 'node:sqlite';

const REPO = resolve(dirname(new URL(import.meta.url).pathname), '../..');
const APPLE_EPOCH_MS = 978307200000; // 2001-01-01T00:00:00Z

const { values: args } = parseArgs({
  options: {
    since: { type: 'string' },
    out: { type: 'string', default: resolve(REPO, 'data/sms/messages.jsonl') },
    db: { type: 'string', default: `${homedir()}/Library/Messages/chat.db` },
  },
});

/** Pulls the plain text out of an `attributedBody` blob (an NSAttributedString in Apple's
 * typedstream format), used when `message.text` is empty, as on recent macOS versions. */
function textFromAttributedBody(blob) {
  if (!blob) return null;
  const buf = Buffer.from(blob);
  const marker = buf.indexOf('NSString');
  if (marker < 0) return null;
  // After the class name come a few header bytes, then '+' (0x2B) and the string length.
  let pos = buf.indexOf(0x2b, marker + 8);
  if (pos < 0 || pos > marker + 20) return null;
  pos += 1;
  let length;
  if (buf[pos] === 0x81) {
    length = buf.readUInt16LE(pos + 1);
    pos += 3;
  } else if (buf[pos] === 0x82) {
    length = buf.readUInt32LE(pos + 1);
    pos += 5;
  } else {
    length = buf[pos];
    pos += 1;
  }
  return buf.subarray(pos, pos + length).toString('utf8');
}

let sinceMs2001 = 0;
if (args.since) {
  const since = new Date(`${args.since}T00:00:00`);
  if (Number.isNaN(since.getTime())) {
    console.error(`--since must be a date like 2024-01-01, got "${args.since}"`);
    process.exit(1);
  }
  sinceMs2001 = since.getTime() - APPLE_EPOCH_MS;
}

let db;
try {
  db = new DatabaseSync(args.db, { readOnly: true });
  db.prepare('SELECT 1 FROM message LIMIT 1').get();
} catch (err) {
  console.error(`Cannot read ${args.db}: ${err.message}`);
  console.error(
    'Give Full Disk Access to the app running this command (System Settings → Privacy & ' +
      'Security → Full Disk Access), quit and reopen that app, then run it again.',
  );
  process.exit(1);
}

// date is nanoseconds since 2001-01-01 (seconds on very old databases); convert to ms in
// SQL so the value stays within JavaScript's safe integer range.
const rows = db
  .prepare(
    `SELECT * FROM (
       SELECT m.ROWID AS id,
              CASE WHEN m.date > 100000000000 THEN m.date / 1000000 ELSE m.date * 1000 END AS ms,
              m.text, m.attributedBody, m.is_from_me, m.service,
              h.id AS handle,
              (SELECT COUNT(*) FROM chat_message_join cmj
                 JOIN chat_handle_join chj ON chj.chat_id = cmj.chat_id
                WHERE cmj.message_id = m.ROWID) AS participants
         FROM message m
         LEFT JOIN handle h ON h.ROWID = m.handle_id
        WHERE m.item_type = 0 AND m.associated_message_type = 0)
      WHERE ms >= ?
      ORDER BY ms`,
  )
  .all(sinceMs2001);
db.close();

const out = [];
let skippedEmpty = 0;
for (const r of rows) {
  const text = (r.text || textFromAttributedBody(r.attributedBody) || '')
    .replace(/\uFFFC/g, '')
    .trim();
  if (!text) {
    skippedEmpty += 1;
    continue;
  }
  out.push({
    id: r.id,
    time: new Date(Number(r.ms) + APPLE_EPOCH_MS).toISOString(),
    from_me: Boolean(r.is_from_me),
    group: r.participants > 1,
    handle: r.handle ?? '',
    service: r.service,
    text,
  });
}

mkdirSync(dirname(args.out), { recursive: true });
writeFileSync(args.out, out.map((m) => JSON.stringify(m)).join('\n') + '\n');

const received = out.filter((m) => !m.from_me);
const byHandle = new Map();
for (const m of received) byHandle.set(m.handle, (byHandle.get(m.handle) ?? 0) + 1);
const top = [...byHandle.entries()].sort((a, b) => b[1] - a[1]);

console.log(`Exported ${out.length} messages to ${args.out}`);
console.log(
  `  received ${received.length}, sent ${out.length - received.length}, ` +
    `in group chats ${out.filter((m) => m.group).length}; ` +
    `skipped ${skippedEmpty} with no text (attachments only)`,
);
if (out.length) {
  console.log(`  range ${out[0].time} → ${out.at(-1).time}`);
  console.log(`  ${byHandle.size} senders; top 30 by messages received:`);
  for (const [h, n] of top.slice(0, 30)) console.log(`    ${String(n).padStart(6)}  ${h}`);
}
