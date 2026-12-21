/**
 * The Inbox (SPEC §6.7, Phase 9b). The server stores each captured message and the owner's
 * decision; the app parses, matches and groups them (packages/parsers), so no request does that
 * work (R19). A transaction is written only on Confirm, through the same code as Add.
 *
 * - POST /           store messages, as a list or one flat message (the Shortcut, v0.28); the same
 *                    text within 24 hours is stored once (v0.27)
 * - GET  /           pending messages, those decided in the last 3 days (a late twin finds its
 *                    partner), and each payee's last confirmed category
 * - POST /confirm    create the transaction and mark its messages, in one batch
 * - POST /merge      link messages to an existing transaction (fills its time and place)
 * - POST /ignore     ignore messages; POST /restore undoes it
 */
import {
  InboxConfirmSchema,
  InboxIdsSchema,
  InboxMergeSchema,
  InboxPostSchema,
  conflict,
  newId,
  notFound,
  nowIso,
  type InboxPostResult,
  type InboxResponse,
  type PayeeCategory,
  type RawMessage,
} from '@mm/core';
import { and, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { rawMessages, transactions } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { loadTransaction } from '../lib/labels';
import { createTransaction } from '../lib/transactions';
import { validate } from '../lib/validator';

export const inboxRoute = new Hono<AppEnv>();

const DAY = 86400000;

/** SHA-256 (hex) of the text with whitespace collapsed. */
async function textHash(body: string): Promise<string> {
  const text = body.replace(/\s+/g, ' ').trim();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The columns an inbox message is returned with. */
const messageColumns = {
  id: rawMessages.id,
  channel: rawMessages.channel,
  sender: rawMessages.sender,
  body: rawMessages.body,
  receivedAt: rawMessages.receivedAt,
  utcOffset: rawMessages.utcOffset,
  latitude: rawMessages.latitude,
  longitude: rawMessages.longitude,
  status: rawMessages.status,
  transactionId: rawMessages.transactionId,
  decidedAt: rawMessages.decidedAt,
};

/** The live messages with these ids. */
function findMessages(db: Db, ids: readonly string[]) {
  return db
    .select(messageColumns)
    .from(rawMessages)
    .where(and(inArray(rawMessages.id, [...ids]), isNull(rawMessages.deletedAt)));
}

/** All the messages must exist and still be pending. */
async function pendingMessages(db: Db, ids: readonly string[]) {
  const unique = [...new Set(ids)];
  const found = await findMessages(db, unique);
  if (found.length !== unique.length) throw notFound('Message not found');
  if (found.some((m) => m.status !== 'pending')) {
    throw conflict('These messages were already handled: refresh the Inbox');
  }
  return unique;
}

inboxRoute.post('/', validate('json', InboxPostSchema), async (c) => {
  const { messages } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const now = nowIso();
  const incoming = await Promise.all(
    messages.map(async (m) => ({ ...m, bodyHash: await textHash(m.body) })),
  );
  const hashes = [...new Set(incoming.map((m) => m.bodyHash))];
  const stored = hashes.length
    ? await db
        .select({ bodyHash: rawMessages.bodyHash, receivedAt: rawMessages.receivedAt })
        .from(rawMessages)
        .where(and(inArray(rawMessages.bodyHash, hashes), isNull(rawMessages.deletedAt)))
    : [];
  const seen = stored.map((s) => ({ hash: s.bodyHash, at: Date.parse(s.receivedAt) }));
  const rows = [];
  let duplicates = 0;
  for (const m of incoming) {
    const receivedAt = m.receivedAt ?? now;
    const at = Date.parse(receivedAt);
    if (seen.some((s) => s.hash === m.bodyHash && Math.abs(s.at - at) < DAY)) {
      duplicates += 1;
      continue;
    }
    seen.push({ hash: m.bodyHash, at });
    rows.push({
      id: newId(),
      channel: m.channel,
      sender: m.sender,
      body: m.body,
      bodyHash: m.bodyHash,
      receivedAt,
      utcOffset: m.utcOffset ?? null,
      latitude: m.latitude ?? null,
      longitude: m.longitude ?? null,
      status: 'pending' as const,
      transactionId: null,
      decidedAt: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
  }
  // One INSERT per message keeps each statement well under D1's 100 bound parameters.
  const inserts = rows.map((r) => db.insert(rawMessages).values(r));
  if (inserts.length > 0) await db.batch(inserts as [(typeof inserts)[number]]);
  return c.json({ added: rows.length, duplicates } satisfies InboxPostResult, 201);
});

inboxRoute.get('/', async (c) => {
  const db = getDb(c.env.DB);
  const since = new Date(Date.now() - 3 * DAY).toISOString();
  const messages: RawMessage[] = await db
    .select(messageColumns)
    .from(rawMessages)
    .where(
      and(
        isNull(rawMessages.deletedAt),
        or(eq(rawMessages.status, 'pending'), gte(rawMessages.decidedAt, since)),
      ),
    )
    .orderBy(rawMessages.receivedAt);
  // Each payee's last confirmed category ("merchant memory", SPEC §6.7).
  const payeeCategories = (
    await db.all<{ merchant: string; categoryId: string }>(sql`
      SELECT merchant, category_id AS categoryId FROM (
        SELECT lower(trim(merchant)) AS merchant, category_id,
          ROW_NUMBER() OVER (
            PARTITION BY lower(trim(merchant)) ORDER BY date DESC, created_at DESC
          ) AS rn
        FROM ${transactions}
        WHERE status = 'confirmed' AND deleted_at IS NULL
          AND merchant IS NOT NULL AND trim(merchant) <> '' AND category_id IS NOT NULL
      ) WHERE rn = 1`)
  ).map((r): PayeeCategory => ({ merchant: r.merchant, categoryId: r.categoryId }));
  return c.json({ messages, payeeCategories } satisfies InboxResponse);
});

inboxRoute.post('/confirm', validate('json', InboxConfirmSchema), async (c) => {
  const { messageIds, transaction } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const ids = await pendingMessages(db, messageIds);
  const id = transaction.id ?? newId();
  const now = nowIso();
  await createTransaction(db, c.env, { ...transaction, id, source: 'sms', status: 'confirmed' }, [
    db
      .update(rawMessages)
      .set({ status: 'confirmed', transactionId: id, decidedAt: now, updatedAt: now })
      .where(and(inArray(rawMessages.id, ids), eq(rawMessages.status, 'pending'))),
  ]);
  return c.json(await loadTransaction(db, id), 201);
});

inboxRoute.post('/merge', validate('json', InboxMergeSchema), async (c) => {
  const { messageIds, transactionId, ...place } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const ids = await pendingMessages(db, messageIds);
  const target = await db.query.transactions.findFirst({
    where: and(eq(transactions.id, transactionId), isNull(transactions.deletedAt)),
  });
  if (!target) throw notFound('Transaction not found');
  const now = nowIso();
  // The time and place only fill gaps: they never change totals, so a locked month is fine.
  const fill = {
    ...(target.occurredAt === null && place.occurredAt
      ? { occurredAt: place.occurredAt, utcOffset: place.utcOffset ?? null }
      : {}),
    ...(target.latitude === null && place.latitude != null && place.longitude != null
      ? { latitude: place.latitude, longitude: place.longitude }
      : {}),
  };
  await db.batch([
    db
      .update(rawMessages)
      .set({ status: 'merged', transactionId, decidedAt: now, updatedAt: now })
      .where(and(inArray(rawMessages.id, ids), eq(rawMessages.status, 'pending'))),
    db
      .update(transactions)
      .set({ ...fill, updatedAt: now })
      .where(eq(transactions.id, transactionId)),
  ]);
  return c.json(await loadTransaction(db, transactionId));
});

inboxRoute.post('/ignore', validate('json', InboxIdsSchema), async (c) => {
  const db = getDb(c.env.DB);
  const ids = await pendingMessages(db, c.req.valid('json').messageIds);
  const now = nowIso();
  await db
    .update(rawMessages)
    .set({ status: 'ignored', decidedAt: now, updatedAt: now })
    .where(and(inArray(rawMessages.id, ids), eq(rawMessages.status, 'pending')));
  return c.json({ ignored: ids.length });
});

/** Undo Ignore: only ignored messages go back to the Inbox. */
inboxRoute.post('/restore', validate('json', InboxIdsSchema), async (c) => {
  const db = getDb(c.env.DB);
  const ids = [...new Set(c.req.valid('json').messageIds)];
  const found = await findMessages(db, ids);
  if (found.length !== ids.length) throw notFound('Message not found');
  if (found.some((m) => m.status !== 'ignored')) {
    throw conflict('Only ignored messages can be brought back');
  }
  const now = nowIso();
  await db
    .update(rawMessages)
    .set({ status: 'pending', decidedAt: null, updatedAt: now })
    .where(inArray(rawMessages.id, ids));
  return c.json({ restored: ids.length });
});
