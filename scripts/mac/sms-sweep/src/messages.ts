/**
 * Reading the Mac's Messages database (`~/Library/Messages/chat.db`) for the SMS sweep
 * (SPEC §6.7 channel 2, v0.29). Read-only. The process needs Full Disk Access.
 *
 * Kept: messages received (not sent) by SMS or RCS, outside group chats, with text. Bank alerts
 * are always SMS from a sender id, never in a group (all 1,562 transactions in the history).
 * Left out: iMessages, reactions (tapbacks), system rows and attachment-only messages.
 */
import { DatabaseSync } from 'node:sqlite';

/** 2001-01-01T00:00:00Z, the start of Apple's clock. */
export const APPLE_EPOCH_MS = 978307200000;

export interface ChatMessage {
  /** `message.ROWID`. */
  rowId: number;
  /** When it was received, in ms since the Unix epoch. */
  ms: number;
  /** The sender id (e.g. `AD-HDFCBK-S`), or '' when unknown. */
  sender: string;
  text: string;
}

export interface ReadResult {
  messages: ChatMessage[];
  /** Received SMS in group chats (left out). */
  inGroups: number;
  /** Received SMS without text, e.g. an image only (left out). */
  withoutText: number;
}

/** The database can't be opened: usually Full Disk Access is missing. */
export class MessagesDbError extends Error {}

/**
 * Pulls the plain text out of an `attributedBody` blob (an NSAttributedString in Apple's
 * typedstream format), used when `message.text` is empty, as on recent macOS versions.
 * Ported from `scripts/sms/export-messages.mjs`.
 */
export function textFromAttributedBody(blob: Uint8Array | null | undefined): string | null {
  if (!blob || blob.length === 0) return null;
  const buf = Buffer.from(blob.buffer, blob.byteOffset, blob.byteLength);
  const marker = buf.indexOf('NSString');
  if (marker < 0) return null;
  // After the class name come a few header bytes, then '+' (0x2B) and the string length.
  let pos = buf.indexOf(0x2b, marker + 8);
  if (pos < 0 || pos > marker + 20) return null;
  pos += 1;
  let length: number;
  if (buf[pos] === 0x81) {
    if (pos + 3 > buf.length) return null;
    length = buf.readUInt16LE(pos + 1);
    pos += 3;
  } else if (buf[pos] === 0x82) {
    if (pos + 5 > buf.length) return null;
    length = buf.readUInt32LE(pos + 1);
    pos += 5;
  } else {
    if (pos >= buf.length) return null;
    length = buf[pos] ?? 0;
    pos += 1;
  }
  return buf.subarray(pos, pos + length).toString('utf8');
}

/** Opens the database read-only and checks it is a Messages database. */
export function openMessagesDb(path: string): DatabaseSync {
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(path, { readOnly: true });
    db.prepare('SELECT 1 FROM message LIMIT 1').get();
    return db;
  } catch (err) {
    db?.close();
    throw new MessagesDbError(`Cannot read ${path}: ${(err as Error).message}`);
  }
}

/** True when the database can be opened (for the console's status line). */
export function canReadMessagesDb(path: string): boolean {
  try {
    openMessagesDb(path).close();
    return true;
  } catch {
    return false;
  }
}

interface Row {
  id: number;
  ms: number;
  text: string | null;
  attributedBody: Uint8Array | null;
  handle: string | null;
  participants: number;
}

/** The received SMS and RCS since `sinceMs` (Unix ms), oldest first. */
export function readMessages(path: string, sinceMs: number): ReadResult {
  const db = openMessagesDb(path);
  try {
    // `date` is nanoseconds since 2001 (seconds on very old databases). It's converted to ms in
    // SQL so the value stays within JavaScript's safe integer range.
    const rows = db
      .prepare(
        `SELECT m.ROWID AS id,
                CASE WHEN m.date > 100000000000 THEN m.date / 1000000 ELSE m.date * 1000 END AS ms,
                m.text, m.attributedBody,
                h.id AS handle,
                (SELECT COUNT(*) FROM chat_message_join cmj
                   JOIN chat_handle_join chj ON chj.chat_id = cmj.chat_id
                  WHERE cmj.message_id = m.ROWID) AS participants
           FROM message m
           LEFT JOIN handle h ON h.ROWID = m.handle_id
          WHERE m.item_type = 0
            AND m.associated_message_type = 0
            AND m.is_from_me = 0
            AND m.service IN ('SMS', 'RCS')
            AND (CASE WHEN m.date > 100000000000 THEN m.date / 1000000 ELSE m.date * 1000 END) >= ?
          ORDER BY ms, m.ROWID`,
      )
      .all(sinceMs - APPLE_EPOCH_MS) as unknown as Row[];

    const result: ReadResult = { messages: [], inGroups: 0, withoutText: 0 };
    for (const r of rows) {
      if (Number(r.participants) > 1) {
        result.inGroups += 1;
        continue;
      }
      const text = (r.text || textFromAttributedBody(r.attributedBody) || '')
        .replace(/\uFFFC/g, '')
        .trim();
      if (!text) {
        result.withoutText += 1;
        continue;
      }
      result.messages.push({
        rowId: Number(r.id),
        ms: Number(r.ms) + APPLE_EPOCH_MS,
        sender: r.handle ?? '',
        text,
      });
    }
    return result;
  } finally {
    db.close();
  }
}
