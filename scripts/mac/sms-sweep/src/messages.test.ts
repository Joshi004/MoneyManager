/**
 * Reading a synthetic Messages database: the tables and columns the sweep uses, with made-up
 * messages (R10: no real data in tests).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  APPLE_EPOCH_MS,
  MessagesDbError,
  canReadMessagesDb,
  readMessages,
  textFromAttributedBody,
} from './messages';

/** A minimal typedstream NSAttributedString blob holding `text`. */
function attributedBody(text: string): Uint8Array {
  const bytes = Buffer.from(text, 'utf8');
  let length: Buffer;
  if (bytes.length < 0x80) length = Buffer.from([bytes.length]);
  else if (bytes.length <= 0xffff) {
    length = Buffer.alloc(3);
    length[0] = 0x81;
    length.writeUInt16LE(bytes.length, 1);
  } else {
    length = Buffer.alloc(5);
    length[0] = 0x82;
    length.writeUInt32LE(bytes.length, 1);
  }
  return Buffer.concat([
    Buffer.from(
      '\x04\x0bstreamtyped\x81\xe8\x03\x84\x01@\x84\x84\x84\x12NSAttributedString\x00\x84\x84\x08NSObject\x00\x85\x92\x84\x84\x84',
    ),
    Buffer.from('NSString'),
    Buffer.from([0x01, 0x94, 0x84, 0x01, 0x2b]),
    length,
    bytes,
    Buffer.from([0x86, 0x84, 0x02, 0x69, 0x49]),
  ]);
}

describe('textFromAttributedBody', () => {
  it('reads short, 2-byte and 4-byte lengths', () => {
    for (const text of ['Rs.250 debited from a/c 1234', 'é'.repeat(200), 'x'.repeat(70_000)]) {
      expect(textFromAttributedBody(attributedBody(text))).toBe(text);
    }
  });

  it('gives null for an empty or unknown blob', () => {
    expect(textFromAttributedBody(null)).toBeNull();
    expect(textFromAttributedBody(new Uint8Array())).toBeNull();
    expect(textFromAttributedBody(Buffer.from('no string class here'))).toBeNull();
  });
});

describe('readMessages', () => {
  const NOW = Date.UTC(2026, 11, 21, 8, 0, 0);
  const HOUR = 3_600_000;
  let dir: string;
  let path: string;

  /** Apple's clock: nanoseconds since 2001. */
  const appleNs = (ms: number) => BigInt(ms - APPLE_EPOCH_MS) * 1_000_000n;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'sms-sweep-test-'));
    path = join(dir, 'chat.db');
    const db = new DatabaseSync(path);
    db.exec(`
      CREATE TABLE handle (ROWID INTEGER PRIMARY KEY, id TEXT);
      CREATE TABLE message (
        ROWID INTEGER PRIMARY KEY, date INTEGER, text TEXT, attributedBody BLOB,
        is_from_me INTEGER, service TEXT, handle_id INTEGER,
        item_type INTEGER DEFAULT 0, associated_message_type INTEGER DEFAULT 0);
      CREATE TABLE chat_message_join (chat_id INTEGER, message_id INTEGER);
      CREATE TABLE chat_handle_join (chat_id INTEGER, handle_id INTEGER);
      INSERT INTO handle VALUES (1, 'AD-HDFCBK'), (2, 'MASHREQ'), (3, '+971500000001'), (4, '+971500000002');
      -- chat 1: the bank alone; chat 2: a group of two people; chat 3: Mashreq alone
      INSERT INTO chat_handle_join VALUES (1, 1), (2, 3), (2, 4), (3, 2);
    `);
    const insert = db.prepare(
      `INSERT INTO message (ROWID, date, text, attributedBody, is_from_me, service, handle_id,
         item_type, associated_message_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const inChat = db.prepare('INSERT INTO chat_message_join VALUES (?, ?)');
    const add = (
      id: number,
      ms: number,
      o: {
        text?: string | null;
        body?: Uint8Array | null;
        fromMe?: number;
        service?: string;
        handle?: number;
        chat?: number;
        itemType?: number;
        assoc?: number;
      },
    ) => {
      insert.run(
        id,
        appleNs(ms),
        o.text ?? null,
        o.body ?? null,
        o.fromMe ?? 0,
        o.service ?? 'SMS',
        o.handle ?? 1,
        o.itemType ?? 0,
        o.assoc ?? 0,
      );
      inChat.run(o.chat ?? 1, id);
    };
    add(1, NOW - 50 * HOUR, { text: 'Rs.1 debited from a/c 1234 (too old)' });
    add(2, NOW - 5 * HOUR, { text: 'Rs.2 debited from a/c 1234' });
    add(3, NOW - 4 * HOUR, {
      body: attributedBody('AED 3.00 spent on card 5678'),
      handle: 2,
      chat: 3,
    });
    add(4, NOW - 3 * HOUR, { text: 'Rs.4 sent by me', fromMe: 1 });
    add(5, NOW - 3 * HOUR, { text: 'Rs.5 by iMessage', service: 'iMessage' });
    add(6, NOW - 2 * HOUR, { text: 'Rs.6 in a group', handle: 3, chat: 2 });
    add(7, NOW - 2 * HOUR, { text: 'Liked “Rs.2”', assoc: 2000 });
    add(8, NOW - 2 * HOUR, { text: null, body: null }); // an image only
    add(9, NOW - 1 * HOUR, { text: 'Rs.9 credited \uFFFC to a/c 1234 by RCS ', service: 'RCS' });
    add(10, NOW - 1 * HOUR, { text: 'Group renamed', itemType: 2 });
    db.close();
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('keeps the received SMS and RCS since the start, oldest first', () => {
    const result = readMessages(path, NOW - 24 * HOUR);
    expect(result.messages).toEqual([
      { rowId: 2, ms: NOW - 5 * HOUR, sender: 'AD-HDFCBK', text: 'Rs.2 debited from a/c 1234' },
      { rowId: 3, ms: NOW - 4 * HOUR, sender: 'MASHREQ', text: 'AED 3.00 spent on card 5678' },
      {
        rowId: 9,
        ms: NOW - 1 * HOUR,
        sender: 'AD-HDFCBK',
        text: 'Rs.9 credited  to a/c 1234 by RCS',
      },
    ]);
    expect(result.inGroups).toBe(1);
    expect(result.withoutText).toBe(1);
  });

  it('starts at the given time', () => {
    expect(readMessages(path, NOW - 3 * HOUR).messages.map((m) => m.rowId)).toEqual([9]);
    expect(readMessages(path, NOW - 60 * HOUR).messages.map((m) => m.rowId)).toEqual([1, 2, 3, 9]);
  });

  it("says when the database can't be read", () => {
    const missing = join(dir, 'missing.db');
    expect(canReadMessagesDb(path)).toBe(true);
    expect(canReadMessagesDb(missing)).toBe(false);
    expect(() => readMessages(missing, 0)).toThrow(MessagesDbError);
  });
});
