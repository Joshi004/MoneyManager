/**
 * The Inbox (SPEC §6.7, Phase 9b). The server stores each captured message and the owner's
 * decision; the app parses, matches and groups them (packages/parsers), so no request does that
 * work (R19). A transaction is written only on Confirm, through the same code as Add.
 *
 * - POST /           store messages, as a list or one flat message (the Shortcut, v0.28); the same
 *                    text within 24 hours is stored once (v0.27)
 * - GET  /           pending messages, those decided in the last 3 days (a late twin finds its
 *                    partner), and each payee's last confirmed category
 * - POST /confirm    create the transaction and mark its messages, in one batch; a transaction id
 *                    already recorded answers 200 with the stored row (v0.53)
 * - POST /confirm-many  Confirm all ready: up to 25 items, all or nothing, in one batch (v0.38)
 * - POST /unconfirm  Undo of Confirm: delete those transactions, messages back to pending (v0.38)
 * - POST /merge      link messages to an existing transaction (fills its time and place)
 * - POST /ignore     ignore messages; POST /restore undoes it
 *
 * Every decision also appends a `message_events` row in the same batch (the message decision log,
 * U2): what the app proposed, sent as an optional `event`, and what was saved (v0.30–0.31).
 */
import {
  DomainError,
  InboxActionSchema,
  InboxConfirmManySchema,
  InboxConfirmSchema,
  InboxMergeSchema,
  InboxPostSchema,
  InboxUnconfirmSchema,
  changedFields,
  conflict,
  newId,
  notFound,
  nowIso,
  type InboxConfirmManyResult,
  type InboxPostResult,
  type MessageEventInSchema,
  type MessageEventKind,
  type InboxResponse,
  type PayeeCategory,
  type RawMessage,
} from '@mm/core';
import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { Hono } from 'hono';
import type { z } from 'zod';
import { messageEvents, rawMessages, transactions } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { loadTransaction, recordedTransaction } from '../lib/labels';
import { assertMonthsOpen } from '../lib/months';
import { liveTradeOf, tradeStatements } from '../lib/trades';
import { createTransaction, loadBatchContext, prepareTransaction } from '../lib/transactions';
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

/** The most ids in one IN list: D1 binds at most 100 parameters per statement. */
const IN_MAX = 90;

/** The live messages with these ids (in lists of 90, for a batch of items). */
async function findMessages(db: Db, ids: readonly string[]) {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += IN_MAX) chunks.push(ids.slice(i, i + IN_MAX));
  const found = await Promise.all(
    chunks.map((chunk) =>
      db
        .select(messageColumns)
        .from(rawMessages)
        .where(and(inArray(rawMessages.id, chunk), isNull(rawMessages.deletedAt))),
    ),
  );
  return found.flat();
}

/** All the messages must exist and still be pending. */
async function pendingMessages(db: Db, ids: readonly string[]) {
  const unique = [...new Set(ids)];
  const found = await findMessages(db, unique);
  if (found.length !== unique.length) throw notFound('Message not found');
  if (found.some((m) => m.status !== 'pending')) {
    // The field tells a waiting Confirm that its message was handled on another device (v0.60).
    throw conflict('These messages were already handled: refresh the Inbox', 'messageIds');
  }
  return unique;
}

/**
 * The decision log row for one action. Without the app's `event` (an older cached app) the
 * decision is still recorded, with no proposal and no parser version (v0.31).
 */
function eventInsert(
  db: Db,
  input: {
    kind: MessageEventKind;
    messageIds: readonly string[];
    event: z.output<typeof MessageEventInSchema> | undefined;
    transactionId?: string | null;
    result?: unknown;
    changed?: string[] | null;
    at: string;
  },
) {
  const { event } = input;
  const json = (v: unknown) => (v === undefined || v === null ? null : JSON.stringify(v));
  return db.insert(messageEvents).values({
    id: newId(),
    kind: input.kind,
    messageIdsJson: JSON.stringify(input.messageIds),
    groupKind: event?.groupKind ?? null,
    templateIdsJson: json(event?.templateIds),
    parserVersion: event?.parserVersion ?? null,
    proposalJson: json(event?.proposal),
    resultJson: json(input.result),
    changedFieldsJson: json(input.changed),
    editorOpened: event?.editorOpened ?? false,
    ignoreReason: input.kind === 'ignored' ? (event?.ignoreReason ?? null) : null,
    transactionId: input.transactionId ?? null,
    createdAt: input.at,
    updatedAt: input.at,
    deletedAt: null,
  });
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
  // The newest message, decided or not, for "All caught up · Last message …" (v0.38).
  const [latest] = await db
    .select({ receivedAt: rawMessages.receivedAt, channel: rawMessages.channel })
    .from(rawMessages)
    .where(isNull(rawMessages.deletedAt))
    .orderBy(desc(rawMessages.receivedAt))
    .limit(1);
  return c.json({ messages, payeeCategories, latest: latest ?? null } satisfies InboxResponse);
});

inboxRoute.post('/confirm', validate('json', InboxConfirmSchema), async (c) => {
  const { messageIds, transaction, event } = c.req.valid('json');
  const db = getDb(c.env.DB);
  // Sent again: its messages are no longer pending, so this comes before that check.
  const recorded = await recordedTransaction(db, transaction.id);
  if (recorded) return c.json(recorded, 200);
  const ids = await pendingMessages(db, messageIds);
  const id = transaction.id ?? newId();
  const now = nowIso();
  const saved = { ...transaction, id, source: 'sms' as const, status: 'confirmed' as const };
  // A rule error throws before the batch: then neither the transaction nor the event is written.
  await createTransaction(db, c.env, saved, [
    db
      .update(rawMessages)
      .set({ status: 'confirmed', transactionId: id, decidedAt: now, updatedAt: now })
      .where(and(inArray(rawMessages.id, ids), eq(rawMessages.status, 'pending'))),
    eventInsert(db, {
      kind: 'confirmed',
      messageIds,
      event,
      transactionId: id,
      result: saved,
      changed: event?.proposal ? changedFields(event.proposal.draft, saved) : null,
      at: now,
    }),
  ]);
  return c.json(await loadTransaction(db, id), 201);
});

/**
 * Confirm all ready (v0.38, D9): up to 25 items in one batch, so all are recorded or none. The
 * accounts, categories, settings and rates are loaded once for the whole batch (D1 allows 50
 * queries per request; a batch counts as one). A rule error names the item it came from.
 */
inboxRoute.post('/confirm-many', validate('json', InboxConfirmManySchema), async (c) => {
  const { items } = c.req.valid('json');
  const db = getDb(c.env.DB);
  await pendingMessages(
    db,
    items.flatMap((i) => i.messageIds),
  );
  const saved = items.map((i) => ({
    ...i.transaction,
    id: i.transaction.id ?? newId(),
    source: 'sms' as const,
    status: 'confirmed' as const,
  }));
  const ctx = await loadBatchContext(db, c.env, saved);
  const now = nowIso();
  const statements: BatchItem<'sqlite'>[] = [];
  for (const [n, item] of items.entries()) {
    const transaction = saved[n]!;
    let prepared;
    try {
      prepared = await prepareTransaction(db, c.env, transaction, ctx);
    } catch (e) {
      if (!(e instanceof DomainError)) throw e;
      const what = transaction.merchant?.trim() || `Item ${n + 1}`;
      throw new DomainError(e.code, `${what}: ${e.message}`, e.field);
    }
    statements.push(
      ...prepared.statements,
      db
        .update(rawMessages)
        .set({ status: 'confirmed', transactionId: prepared.id, decidedAt: now, updatedAt: now })
        .where(and(inArray(rawMessages.id, item.messageIds), eq(rawMessages.status, 'pending'))),
      eventInsert(db, {
        kind: 'confirmed',
        messageIds: item.messageIds,
        event: item.event,
        transactionId: prepared.id,
        result: transaction,
        changed: item.event?.proposal
          ? changedFields(item.event.proposal.draft, transaction)
          : null,
        at: now,
      }),
    );
  }
  await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
  return c.json({ transactionIds: saved.map((t) => t.id) } satisfies InboxConfirmManyResult, 201);
});

/**
 * Undo of Confirm (v0.38): soft-deletes exactly these transactions, returns the messages they
 * were confirmed from to the Inbox and logs an `unconfirmed` decision for each, in one batch. A
 * linked entry goes with its payment, whose `updated_at` also moves when only the part changes.
 * Refused (nothing changes) for a transaction not confirmed from the Inbox, deleted, changed
 * since it was confirmed (its `updated_at` moved: edited, or a message merged into it), or in a
 * locked month.
 */
inboxRoute.post('/unconfirm', validate('json', InboxUnconfirmSchema), async (c) => {
  const { transactionIds: ids } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const [rows, messages, confirmedEvents] = await Promise.all([
    db
      .select({
        id: transactions.id,
        date: transactions.date,
        type: transactions.type,
        merchant: transactions.merchant,
        createdAt: transactions.createdAt,
        updatedAt: transactions.updatedAt,
        deletedAt: transactions.deletedAt,
      })
      .from(transactions)
      .where(inArray(transactions.id, ids)),
    db
      .select({ id: rawMessages.id, transactionId: rawMessages.transactionId })
      .from(rawMessages)
      .where(
        and(
          inArray(rawMessages.transactionId, ids),
          eq(rawMessages.status, 'confirmed'),
          isNull(rawMessages.deletedAt),
        ),
      ),
    db
      .select({
        transactionId: messageEvents.transactionId,
        groupKind: messageEvents.groupKind,
        templateIdsJson: messageEvents.templateIdsJson,
        parserVersion: messageEvents.parserVersion,
        createdAt: messageEvents.createdAt,
      })
      .from(messageEvents)
      .where(
        and(
          inArray(messageEvents.transactionId, ids),
          eq(messageEvents.kind, 'confirmed'),
          isNull(messageEvents.deletedAt),
        ),
      ),
  ]);
  if (rows.length !== ids.length) throw notFound('Transaction not found');
  const byTxn = new Map<string, string[]>();
  for (const m of messages) {
    byTxn.set(m.transactionId!, [...(byTxn.get(m.transactionId!) ?? []), m.id]);
  }
  for (const t of rows) {
    const what = t.merchant?.trim() || 'This transaction';
    if (t.deletedAt !== null) throw conflict(`${what} was already deleted`);
    if (!byTxn.has(t.id)) throw conflict(`${what} wasn't confirmed from the Inbox`);
    if (t.updatedAt !== t.createdAt) {
      throw conflict(`${what} was changed after it was confirmed: delete it from Transactions`);
    }
  }
  await assertMonthsOpen(
    db,
    rows.map((t) => t.date),
  );
  const now = nowIso();
  // A fund buy or sell undone from its own toast takes its trade with it, as Delete does.
  const trades = await Promise.all(
    rows
      .filter((t) => t.type === 'investment' || t.type === 'redemption')
      .map(async (t) => tradeStatements(db, null, await liveTradeOf(db, t.id), now)),
  );
  const latest = new Map<string, (typeof confirmedEvents)[number]>();
  for (const e of confirmedEvents) {
    const seen = latest.get(e.transactionId!);
    if (!seen || seen.createdAt < e.createdAt) latest.set(e.transactionId!, e);
  }
  await db.batch([
    db
      .update(transactions)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          isNull(transactions.deletedAt),
          or(inArray(transactions.id, ids), inArray(transactions.partOfId, ids)),
        ),
      ),
    db
      .update(rawMessages)
      .set({ status: 'pending', transactionId: null, decidedAt: null, updatedAt: now })
      .where(and(inArray(rawMessages.transactionId, ids), eq(rawMessages.status, 'confirmed'))),
    ...trades.flat(),
    ...rows.map((t) => {
      const confirmed = latest.get(t.id);
      return db.insert(messageEvents).values({
        id: newId(),
        kind: 'unconfirmed',
        messageIdsJson: JSON.stringify(byTxn.get(t.id)),
        groupKind: confirmed?.groupKind ?? null,
        templateIdsJson: confirmed?.templateIdsJson ?? null,
        parserVersion: confirmed?.parserVersion ?? null,
        proposalJson: null,
        resultJson: null,
        changedFieldsJson: null,
        editorOpened: false,
        ignoreReason: null,
        transactionId: t.id,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
    }),
  ]);
  return c.json({ unconfirmed: ids.length });
});

inboxRoute.post('/merge', validate('json', InboxMergeSchema), async (c) => {
  const { messageIds, transactionId, event, ...place } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const ids = await pendingMessages(db, messageIds);
  const target = await db.query.transactions.findFirst({
    where: and(eq(transactions.id, transactionId), isNull(transactions.deletedAt)),
  });
  if (!target) throw notFound('Transaction not found');
  if (target.partOfId) {
    throw conflict('This is the owed part of a payment: merge into the payment', 'transactionId');
  }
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
    eventInsert(db, {
      kind: 'merged',
      messageIds,
      event,
      transactionId,
      result: { transactionId },
      at: now,
    }),
  ]);
  return c.json(await loadTransaction(db, transactionId));
});

inboxRoute.post('/ignore', validate('json', InboxActionSchema), async (c) => {
  const { messageIds, event } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const ids = await pendingMessages(db, messageIds);
  const now = nowIso();
  await db.batch([
    db
      .update(rawMessages)
      .set({ status: 'ignored', decidedAt: now, updatedAt: now })
      .where(and(inArray(rawMessages.id, ids), eq(rawMessages.status, 'pending'))),
    eventInsert(db, { kind: 'ignored', messageIds, event, at: now }),
  ]);
  return c.json({ ignored: ids.length });
});

/** Undo Ignore: only ignored messages go back to the Inbox. */
inboxRoute.post('/restore', validate('json', InboxActionSchema), async (c) => {
  const { messageIds, event } = c.req.valid('json');
  const db = getDb(c.env.DB);
  const ids = [...new Set(messageIds)];
  const found = await findMessages(db, ids);
  if (found.length !== ids.length) throw notFound('Message not found');
  if (found.some((m) => m.status !== 'ignored')) {
    throw conflict('Only ignored messages can be brought back');
  }
  const now = nowIso();
  await db.batch([
    db
      .update(rawMessages)
      .set({ status: 'pending', decidedAt: null, updatedAt: now })
      .where(inArray(rawMessages.id, ids)),
    eventInsert(db, { kind: 'restored', messageIds, event, at: now }),
  ]);
  return c.json({ restored: ids.length });
});
