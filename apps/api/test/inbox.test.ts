/**
 * The Inbox API (SPEC §6.7, Phase 9b): storing messages with the 24-hour duplicate rule, the
 * inbox list, and confirm, merge, ignore and restore; Confirm all ready and Undo of Confirm (v0.38).
 */
import {
  newId,
  tableObjects,
  type ExportPage,
  type InboxResponse,
  type RawMessage,
  type Transaction,
  type TransactionDetail,
} from '@mm/core';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { DAY, api, categoryId, createAccount, createTxn } from './helpers';

type Err = { error: { code: string; message: string; field?: string } };
const SPEND = 'Spent Rs.450 On HDFC Bank Card 1111 At SWIGGY On 2026-12-10:13:05:00';

async function paste(bodies: string[], over: Record<string, unknown> = {}) {
  return api<{ added: number; duplicates: number }>('POST', '/inbox', {
    messages: bodies.map((body) => ({ body, ...over })),
  });
}
async function inbox() {
  return (await api<InboxResponse>('GET', '/inbox')).body;
}
/** The decision log rows that name any of these messages, oldest first (read via the export). */
async function eventsFor(ids: readonly string[]) {
  const rows: ReturnType<typeof tableObjects> = [];
  let after: string | undefined;
  for (;;) {
    const q = after ? `?limit=2&after=${after}` : '?limit=2';
    const page = (await api<ExportPage>('GET', `/export/message_events${q}`)).body;
    rows.push(...tableObjects(page));
    if (!page.next) break;
    after = page.next;
  }
  return rows
    .filter((r) =>
      (JSON.parse(String(r.messageIdsJson)) as string[]).some((id) => ids.includes(id)),
    )
    .map((r) => ({
      ...r,
      kind: r.kind,
      ignoreReason: r.ignoreReason,
      messageIds: JSON.parse(String(r.messageIdsJson)) as string[],
      proposal: r.proposalJson
        ? (JSON.parse(String(r.proposalJson)) as Record<string, unknown>)
        : null,
      result: r.resultJson ? (JSON.parse(String(r.resultJson)) as Record<string, unknown>) : null,
      changedFields: r.changedFieldsJson
        ? (JSON.parse(String(r.changedFieldsJson)) as string[])
        : null,
      templateIds: r.templateIdsJson ? (JSON.parse(String(r.templateIdsJson)) as unknown[]) : null,
    }));
}

/** An `event` as the app sends it, for a proposal with this draft. */
function appEvent(draft: Record<string, unknown>, over: Record<string, unknown> = {}) {
  return {
    groupKind: 'single',
    templateIds: ['hdfc-card-spent'],
    parserVersion: 'test-1',
    proposal: {
      draft: {
        type: 'expense',
        accountId: null,
        counterAccountId: null,
        amount: 45000,
        currency: 'INR',
        originalAmount: null,
        originalCurrency: null,
        categoryId: null,
        merchant: 'SWIGGY',
        note: null,
        refNo: null,
        date: DAY,
        occurredAt: '2026-12-10T07:35:00.000Z',
        utcOffset: 330,
        latitude: null,
        longitude: null,
        folioId: null,
        quantity: null,
        ...draft,
      },
      flag: null,
      why: null,
      suggestIgnore: false,
      recordedAs: null,
      missing: [],
      spans: [[{ field: 'amount', start: 9, end: 12 }]],
    },
    editorOpened: false,
    ...over,
  };
}

async function pendingIds(body: string): Promise<string[]> {
  return (await inbox()).messages
    .filter((m) => m.body === body && m.status === 'pending')
    .map((m) => m.id);
}

describe('POST /api/inbox', () => {
  it('stores messages once: the same text within 24 hours is a duplicate', async () => {
    const body = 'Rs.10 spent on HDFC Bank Card x1111 at SHOP ONE on 2026-12-10:10:00:00';
    expect((await paste([body, `  ${body.replace(/ /g, '  ')} `])).body).toEqual({
      added: 1,
      duplicates: 1,
    });
    expect((await paste([body])).body).toEqual({ added: 0, duplicates: 1 });
    // A day later the same text is a new message (monthly alerts repeat word for word).
    const later = new Date(Date.now() + 25 * 3600_000).toISOString();
    expect((await paste([body], { receivedAt: later })).body).toEqual({ added: 1, duplicates: 0 });
  });

  it('a Mac sweep re-scan adds nothing: each message keeps its received time (v0.29)', async () => {
    const shortcut = 'Rs.12 spent on HDFC Bank Card x1111 at SHOP SIX on 2026-12-10:10:00:00';
    const missed = 'Rs.13 spent on HDFC Bank Card x1111 at SHOP SEVEN on 2026-12-11:09:00:00';
    // The Shortcut sent the first one seconds after it arrived; a confirmed or ignored copy counts too.
    await paste([shortcut], { channel: 'shortcut', receivedAt: '2026-12-10T08:30:09+05:30' });
    const ignored = await api('POST', '/inbox/ignore', { messageIds: await pendingIds(shortcut) });
    expect(ignored.status).toBe(200);
    const scan = {
      messages: [
        { channel: 'mac', body: shortcut, receivedAt: '2026-12-10T07:00:03+04:00' },
        { channel: 'mac', body: missed, receivedAt: '2026-12-11T07:30:00+04:00' },
      ],
    };
    expect((await api('POST', '/inbox', scan)).body).toEqual({ added: 1, duplicates: 1 });
    // Days later the owner scans the same days again: everything is already there.
    expect((await api('POST', '/inbox', scan)).body).toEqual({ added: 0, duplicates: 2 });
    const stored = (await inbox()).messages.filter((m) => m.body === missed);
    expect(stored).toMatchObject([{ channel: 'mac', utcOffset: 240, status: 'pending' }]);
  });

  it('keeps the channel, sender, time, offset and place', async () => {
    const body = 'Rs.11 spent on HDFC Bank Card x1111 at SHOP TWO on 2026-12-10:10:00:00';
    const res = await paste([body], {
      channel: 'shortcut',
      sender: 'JM-HDFCBK-S',
      receivedAt: '2026-12-10T10:00:05+05:30',
      utcOffset: 330,
      latitude: 12.9716,
      longitude: 77.5946,
    });
    expect(res.status).toBe(201);
    const stored = (await inbox()).messages.find((m) => m.body === body);
    expect(stored).toMatchObject({
      channel: 'shortcut',
      sender: 'JM-HDFCBK-S',
      receivedAt: '2026-12-10T04:30:05.000Z',
      utcOffset: 330,
      latitude: 12.9716,
      longitude: 77.5946,
      status: 'pending',
    } satisfies Partial<RawMessage>);
  });

  it('refuses empty and oversized requests', async () => {
    expect((await api('POST', '/inbox', { messages: [] })).status).toBe(400);
    const many = Array.from({ length: 101 }, (_, i) => ({ body: `message ${i}` }));
    expect((await api('POST', '/inbox', { messages: many })).status).toBe(400);
    expect((await paste(['   '])).status).toBe(400);
  });
});

describe('POST /api/inbox: one message (the Shortcut, v0.28)', () => {
  it('stores a flat message from the Shortcut, with the offset read from its time', async () => {
    const body = 'Rs.12 spent on HDFC Bank Card x1111 at SHOP THREE on 2026-12-21:11:35:00';
    // What a Shortcut's "Get Contents of URL" sends: one row per field, coordinates as text.
    const shortcut = {
      body,
      sender: 'JM-HDFCBK-S',
      receivedAt: '2026-12-21T11:35:12+04:00',
      latitude: '25.2048',
      longitude: '55.2708',
    };
    const res = await api('POST', '/inbox', shortcut);
    expect(res).toEqual({ status: 201, body: { added: 1, duplicates: 0 } });
    const stored = (await inbox()).messages.find((m) => m.body === body);
    expect(stored).toMatchObject({
      channel: 'shortcut',
      sender: 'JM-HDFCBK-S',
      receivedAt: '2026-12-21T07:35:12.000Z',
      utcOffset: 240,
      latitude: 25.2048,
      longitude: 55.2708,
      status: 'pending',
    } satisfies Partial<RawMessage>);
    // The same SMS again (the Mac sweep, minutes later) is a duplicate.
    const again = await api('POST', '/inbox', {
      ...shortcut,
      receivedAt: '2026-12-21T11:40:00+04:00',
    });
    expect(again.body).toEqual({ added: 0, duplicates: 1 });
  });

  it('stores it without a place when the location is empty', async () => {
    const body = 'Rs.13 spent on HDFC Bank Card x1111 at SHOP FOUR on 2026-12-21:11:36:00';
    const res = await api('POST', '/inbox', { body, latitude: '', longitude: '', receivedAt: '' });
    expect(res.status).toBe(201);
    const stored = (await inbox()).messages.find((m) => m.body === body);
    expect(stored).toMatchObject({
      channel: 'shortcut',
      latitude: null,
      longitude: null,
      utcOffset: null,
    });
  });

  it('refuses a flat message without text', async () => {
    const res = await api<Err>('POST', '/inbox', { sender: 'JM-HDFCBK-S', receivedAt: '' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', message: 'Body is required' });
  });
});

describe('deciding messages', () => {
  it('confirms: the transaction is written with its time and place, and the message is marked', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    await paste([SPEND], { latitude: 12.97, longitude: 77.59 });
    const ids = await pendingIds(SPEND);
    const res = await api<Transaction>('POST', '/inbox/confirm', {
      messageIds: ids,
      transaction: {
        date: DAY,
        type: 'expense',
        accountId: card.id,
        amount: 45000,
        categoryId: categoryId('Food delivery'),
        merchant: 'SWIGGY',
        occurredAt: '2026-12-10T07:35:00.000Z',
        utcOffset: 330,
        latitude: 12.97,
        longitude: 77.59,
      },
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      source: 'sms',
      status: 'confirmed',
      amount: 45000,
      occurredAt: '2026-12-10T07:35:00.000Z',
      utcOffset: 330,
      latitude: 12.97,
      longitude: 77.59,
    });
    const after = (await inbox()).messages.find((m) => m.id === ids[0]);
    expect(after).toMatchObject({ status: 'confirmed', transactionId: res.body.id });

    // A second decision on the same message is refused.
    const again = await api<Err>('POST', '/inbox/ignore', { messageIds: ids });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('CONFLICT');
  });

  it('writes nothing when the transaction breaks a rule', async () => {
    const body = 'Rs.12 spent on HDFC Bank Card x1111 at SHOP THREE on 2026-12-10:10:00:00';
    await paste([body]);
    const ids = await pendingIds(body);
    const res = await api<Err>('POST', '/inbox/confirm', {
      messageIds: ids,
      transaction: {
        date: DAY,
        type: 'expense',
        accountId: '019b0000-0000-7000-8000-000000000000',
        amount: 1200,
      },
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await pendingIds(body)).toEqual(ids);
  });

  it('merges into an existing transaction and fills its time and place', async () => {
    const bank = await createAccount({ name: 'HDFC Savings' });
    const existing = await createTxn({
      type: 'expense',
      accountId: bank.id,
      amount: 99900,
      categoryId: categoryId('Groceries'),
    });
    const body = 'UPDATE: INR 999.00 debited from HDFC Bank XX2222 on 10-DEC-26. Info: GROCER. Avl';
    await paste([body], { latitude: 25.2, longitude: 55.27 });
    const ids = await pendingIds(body);
    const res = await api<Transaction>('POST', '/inbox/merge', {
      messageIds: ids,
      transactionId: existing.body.id,
      occurredAt: '2026-12-10T06:30:00Z',
      utcOffset: 240,
      latitude: 25.2,
      longitude: 55.27,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: existing.body.id,
      amount: 99900,
      occurredAt: '2026-12-10T06:30:00.000Z',
      utcOffset: 240,
      latitude: 25.2,
    });
    expect((await inbox()).messages.find((m) => m.id === ids[0])).toMatchObject({
      status: 'merged',
      transactionId: existing.body.id,
    });
  });

  it('ignores, and restores only ignored messages', async () => {
    const body = 'Get 50% off your next order with code SAVE50';
    await paste([body]);
    const ids = await pendingIds(body);
    expect((await api('POST', '/inbox/ignore', { messageIds: ids })).status).toBe(200);
    expect(await pendingIds(body)).toEqual([]);
    // Decided in the last 3 days: still listed, so a late twin can find it.
    expect((await inbox()).messages.find((m) => m.id === ids[0])?.status).toBe('ignored');
    expect((await api('POST', '/inbox/restore', { messageIds: ids })).status).toBe(200);
    expect(await pendingIds(body)).toEqual(ids);

    const confirmed = (await inbox()).messages.find((m) => m.status === 'confirmed')!;
    const refused = await api<Err>('POST', '/inbox/restore', { messageIds: [confirmed.id] });
    expect(refused.status).toBe(409);
  });

  it('answers 404 for unknown messages', async () => {
    const res = await api('POST', '/inbox/ignore', {
      messageIds: ['019b0000-0000-7000-8000-000000000001'],
    });
    expect(res.status).toBe(404);
  });
});

describe('the message decision log (U2)', () => {
  it('a confirm from the form records the proposal, the result and the changed fields', async () => {
    const card = await createAccount({ name: 'Log Card', type: 'credit_card', last4: '4321' });
    const body = 'Spent Rs.450 On HDFC Bank Card 4321 At SWIGGY On 2026-12-10:13:05:00';
    await paste([body]);
    const ids = await pendingIds(body);
    const transaction = {
      date: DAY,
      type: 'expense',
      accountId: card.id,
      amount: 45000,
      categoryId: categoryId('Groceries'),
      merchant: 'SWIGGY',
      occurredAt: '2026-12-10T07:35:00.000Z',
      utcOffset: 330,
    };
    const event = appEvent(
      { accountId: card.id, categoryId: categoryId('Food delivery') },
      { editorOpened: true },
    );
    const res = await api<Transaction>('POST', '/inbox/confirm', {
      messageIds: ids,
      transaction,
      event,
    });
    expect(res.status).toBe(201);
    const [e, ...more] = await eventsFor(ids);
    expect(more).toEqual([]);
    expect(e).toMatchObject({
      kind: 'confirmed',
      messageIds: ids,
      groupKind: 'single',
      templateIds: ['hdfc-card-spent'],
      parserVersion: 'test-1',
      editorOpened: 1,
      ignoreReason: null,
      transactionId: res.body.id,
      changedFields: ['categoryId'],
      deletedAt: null,
    });
    expect(e!.proposal).toEqual(event.proposal);
    expect(e!.result).toMatchObject({ ...transaction, id: res.body.id, source: 'sms' });

    // The transaction shows its message.
    const detail = await api<TransactionDetail>('GET', `/transactions/${res.body.id}`);
    expect(detail.body.sourceMessages).toEqual([
      { id: ids[0], body, sender: null, channel: 'paste', receivedAt: expect.any(String) },
    ]);
  });

  it('a confirm that breaks a rule writes no event', async () => {
    const body = 'Rs.14 spent on HDFC Bank Card x1111 at SHOP LOG on 2026-12-10:10:00:00';
    await paste([body]);
    const ids = await pendingIds(body);
    const res = await api('POST', '/inbox/confirm', {
      messageIds: ids,
      transaction: {
        date: DAY,
        type: 'expense',
        accountId: '019b0000-0000-7000-8000-000000000000',
        amount: 1400,
      },
      event: appEvent({}),
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await eventsFor(ids)).toEqual([]);
  });

  it('a request without an event (an older app) is still recorded, with no proposal', async () => {
    const body = 'Rs.15 spent on HDFC Bank Card x1111 at SHOP OLD on 2026-12-10:10:00:00';
    await paste([body]);
    const ids = await pendingIds(body);
    expect((await api('POST', '/inbox/ignore', { messageIds: ids })).status).toBe(200);
    expect(await eventsFor(ids)).toMatchObject([
      { kind: 'ignored', proposal: null, parserVersion: null, groupKind: null, editorOpened: 0 },
    ]);
  });

  it('ignore then Undo: two events, the Undo without a proposal', async () => {
    const body = 'Rs.16 spent on HDFC Bank Card x1111 at SHOP UNDO on 2026-12-10:10:00:00';
    await paste([body]);
    const ids = await pendingIds(body);
    const ignore = await api('POST', '/inbox/ignore', {
      messageIds: ids,
      event: appEvent({}, { ignoreReason: 'not_mine' }),
    });
    expect(ignore.status).toBe(200);
    const restore = await api('POST', '/inbox/restore', {
      messageIds: ids,
      event: {
        groupKind: 'single',
        templateIds: ['hdfc-card-spent'],
        parserVersion: 'test-1',
        proposal: null,
      },
    });
    expect(restore.status).toBe(200);
    const events = await eventsFor(ids);
    expect(events.map((e) => [e.kind, e.ignoreReason, e.proposal === null])).toEqual([
      ['ignored', 'not_mine', false],
      ['restored', null, true],
    ]);
  });

  it('a merge records the transaction it went into, and the transaction shows the message', async () => {
    const bank = await createAccount({ name: 'Log Savings' });
    const existing = await createTxn({
      type: 'expense',
      accountId: bank.id,
      amount: 88800,
      categoryId: categoryId('Groceries'),
    });
    const body =
      'UPDATE: INR 888.00 debited from HDFC Bank XX2222 on 10-DEC-26. Info: LOGGROCER. Avl';
    await paste([body]);
    const ids = await pendingIds(body);
    const res = await api('POST', '/inbox/merge', {
      messageIds: ids,
      transactionId: existing.body.id,
      event: appEvent({ amount: 88800 }, { templateIds: ['hdfc-ac-debited'] }),
    });
    expect(res.status).toBe(200);
    expect(await eventsFor(ids)).toMatchObject([
      {
        kind: 'merged',
        transactionId: existing.body.id,
        result: { transactionId: existing.body.id },
        changedFields: null,
      },
    ]);
    const detail = await api<TransactionDetail>('GET', `/transactions/${existing.body.id}`);
    expect(detail.body.sourceMessages.map((m) => m.id)).toEqual(ids);
  });

  it('refuses an oversized proposal and writes nothing', async () => {
    const body = 'Rs.17 spent on HDFC Bank Card x1111 at SHOP BIG on 2026-12-10:10:00:00';
    await paste([body]);
    const ids = await pendingIds(body);
    const spans = Array.from({ length: 90 }, () =>
      Array.from({ length: 40 }, (_, i) => ({
        field: 'merchant',
        start: i * 1000,
        end: i * 1000 + 999,
      })),
    );
    const res = await api<Err>('POST', '/inbox/ignore', {
      messageIds: ids,
      event: { ...appEvent({}), proposal: { ...appEvent({}).proposal, spans } },
    });
    expect(res.status).toBe(400);
    expect(await pendingIds(body)).toEqual(ids);
    expect(await eventsFor(ids)).toEqual([]);
  });

  it('a transaction added by hand has no source messages', async () => {
    const bank = await createAccount({ name: 'Hand Bank' });
    const t = await createTxn({
      type: 'expense',
      accountId: bank.id,
      amount: 100,
      categoryId: categoryId('Groceries'),
    });
    const detail = await api<TransactionDetail>('GET', `/transactions/${t.body.id}`);
    expect(detail.body.sourceMessages).toEqual([]);
  });
});

describe('GET /api/inbox', () => {
  it("lists each payee's last confirmed category", async () => {
    const bank = await createAccount({ name: 'Payee Bank' });
    await createTxn({
      type: 'expense',
      accountId: bank.id,
      amount: 100,
      merchant: ' Blinkit ',
      categoryId: categoryId('Groceries'),
      date: '2026-12-01',
    });
    await createTxn({
      type: 'expense',
      accountId: bank.id,
      amount: 100,
      merchant: 'BLINKIT',
      categoryId: categoryId('Food delivery'),
      date: '2026-12-05',
    });
    const { payeeCategories } = await inbox();
    expect(payeeCategories.find((p) => p.merchant === 'blinkit')).toEqual({
      merchant: 'blinkit',
      categoryId: categoryId('Food delivery'),
    });
  });
});

describe('GET /api/inbox: the last message (v0.38)', () => {
  it('names the newest message, decided or not, with its channel', async () => {
    // Later than every other message of this file (the database is shared by its tests).
    const older = 'Rs.1 spent on HDFC Bank Card x1111 at OLD SHOP on 2026-12-10:10:00:00';
    const newer = 'Rs.2 spent on HDFC Bank Card x1111 at NEW SHOP on 2026-12-11:10:00:00';
    await paste([newer], { channel: 'shortcut', receivedAt: '2099-01-02T05:00:00.000Z' });
    await paste([older], { channel: 'mac', receivedAt: '2099-01-01T05:00:00.000Z' });
    expect((await inbox()).latest).toEqual({
      receivedAt: '2099-01-02T05:00:00.000Z',
      channel: 'shortcut',
    });
    // Decided messages count too.
    await api('POST', '/inbox/ignore', { messageIds: await pendingIds(newer) });
    expect((await inbox()).latest).toMatchObject({ receivedAt: '2099-01-02T05:00:00.000Z' });
  });
});

/** Lock a month directly: the close's own rules are tested in months.test.ts. */
async function lockMonth(month: string) {
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT OR IGNORE INTO month_closes (id, month, status, kind, unlock_log_json, created_at, updated_at)
     VALUES (?, ?, 'locked', 'full', '[]', ?, ?)`,
  )
    .bind(`019b0000-0000-7000-8000-${month.replace('-', '').padStart(12, '0')}`, month, now, now)
    .run();
}

const shop = (n: number, day = '2026-12-10') =>
  `Rs.${n} spent on HDFC Bank Card x1111 at SHOP ${n} on ${day}:10:00:00`;

/** Paste messages and the items Confirm all ready would send for them. */
async function readyItems(
  accountId: string,
  amounts: number[],
  date = DAY,
): Promise<{ messageIds: string[]; transaction: Record<string, unknown>; event: unknown }[]> {
  const bodies = amounts.map((n) => shop(n, date));
  await paste(bodies);
  const messages = (await inbox()).messages;
  return amounts.map((n, i) => {
    const draft = {
      type: 'expense',
      accountId,
      amount: n * 100,
      categoryId: categoryId('Groceries'),
      merchant: `SHOP ${n}`,
      date,
    };
    return {
      messageIds: messages.filter((m) => m.body === bodies[i]).map((m) => m.id),
      transaction: draft,
      event: appEvent(draft),
    };
  });
}

/** The live transactions of these merchants (the database is shared by this file's tests). */
async function liveOf(...merchants: string[]) {
  const all = (await api<Transaction[]>('GET', '/transactions?limit=1000')).body;
  return all.filter((t) => t.merchant !== null && merchants.includes(t.merchant));
}
async function messageOf(id: string) {
  return (await inbox()).messages.find((m) => m.id === id);
}

async function txnRow(id: string) {
  return env.DB.prepare('SELECT deleted_at, updated_at FROM transactions WHERE id = ?')
    .bind(id)
    .first<{ deleted_at: string | null; updated_at: string }>();
}

describe('POST /api/inbox/confirm-many (Confirm all ready, v0.38)', () => {
  it('records every item, marks its messages and logs one event each', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    const items = await readyItems(card.id, [101, 102, 103]);
    const res = await api<{ transactionIds: string[] }>('POST', '/inbox/confirm-many', { items });
    expect(res.status).toBe(201);
    expect(res.body.transactionIds).toHaveLength(3);
    const all = (await api<Transaction[]>('GET', '/transactions')).body;
    for (const [n, id] of res.body.transactionIds.entries()) {
      expect(all.find((t) => t.id === id)).toMatchObject({
        source: 'sms',
        amount: [101, 102, 103][n]! * 100,
        merchant: `SHOP ${[101, 102, 103][n]}`,
      });
    }
    const messages = (await inbox()).messages;
    for (const [n, item] of items.entries()) {
      expect(messages.find((m) => m.id === item.messageIds[0])).toMatchObject({
        status: 'confirmed',
        transactionId: res.body.transactionIds[n],
      });
    }
    const events = await eventsFor(items.flatMap((i) => i.messageIds));
    // Confirm all ready is a confirm from the card, not the form.
    expect(events.map((e) => [e.kind, (e as Record<string, unknown>).editorOpened])).toEqual([
      ['confirmed', 0],
      ['confirmed', 0],
      ['confirmed', 0],
    ]);
    // The server works out what changed: these items were sent without the proposal's time.
    expect(events[0]!.changedFields).toEqual(['occurredAt', 'utcOffset']);
    expect(events[0]!.result).toMatchObject({ amount: 10100, merchant: 'SHOP 101' });
  });

  it('is all or nothing: one item breaking a rule records none and names it', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    const items = await readyItems(card.id, [201, 202]);
    items[1]!.transaction = { ...items[1]!.transaction, categoryId: null };
    const res = await api<Err>('POST', '/inbox/confirm-many', { items });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('SHOP 202: Choose a category');
    expect(await liveOf('SHOP 201', 'SHOP 202')).toEqual([]);
    for (const item of items) {
      expect(await messageOf(item.messageIds[0]!)).toMatchObject({ status: 'pending' });
    }
    expect(await eventsFor(items.flatMap((i) => i.messageIds))).toEqual([]);
  });

  it('refuses more than 25 items, and a message in two items', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    const items = await readyItems(card.id, [301]);
    const many = await api<Err>('POST', '/inbox/confirm-many', {
      items: Array.from({ length: 26 }, () => items[0]),
    });
    expect(many.status).toBe(400);
    const twice = await api<Err>('POST', '/inbox/confirm-many', { items: [items[0], items[0]] });
    expect(twice.status).toBe(400);
    expect(await liveOf('SHOP 301')).toEqual([]);
  });

  it('refuses messages already handled, and a locked month, writing nothing', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    const items = await readyItems(card.id, [401, 402]);
    await api('POST', '/inbox/ignore', { messageIds: items[0]!.messageIds });
    const handled = await api<Err>('POST', '/inbox/confirm-many', { items });
    expect(handled.status).toBe(409);

    const old = await readyItems(card.id, [403], '2026-10-10');
    await lockMonth('2026-10');
    const locked = await api<Err>('POST', '/inbox/confirm-many', { items: [items[1], old[0]] });
    expect(locked.status).toBe(409);
    expect(locked.body.error.message).toMatch(/locked/);
    expect(await liveOf('SHOP 401', 'SHOP 402', 'SHOP 403')).toEqual([]);
  });

  it('refuses fund buys and sells: they go through the form', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    const items = await readyItems(card.id, [501]);
    items[0]!.transaction = { ...items[0]!.transaction, type: 'investment', categoryId: null };
    const res = await api<Err>('POST', '/inbox/confirm-many', { items });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/one at a time/);
  });
});

describe('labels and repeats on Confirm (v0.53)', () => {
  it('a confirm sent twice leaves one transaction and one event', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    const [item] = await readyItems(card.id, [551]);
    const body = { ...item, transaction: { ...item!.transaction, id: newId() } };
    const first = await api<Transaction>('POST', '/inbox/confirm', body);
    expect(first.status).toBe(201);
    const again = await api<Transaction>('POST', '/inbox/confirm', body);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(await liveOf('SHOP 551')).toHaveLength(1);
    expect((await eventsFor(item!.messageIds)).map((e) => e.kind)).toEqual(['confirmed']);
    expect(await messageOf(item!.messageIds[0]!)).toMatchObject({
      status: 'confirmed',
      transactionId: first.body.id,
    });

    // Sent again after Undo: the deleted transaction, and the message stays pending.
    await api('POST', '/inbox/unconfirm', { transactionIds: [first.body.id] });
    const late = await api<Transaction>('POST', '/inbox/confirm', body);
    expect(late.status).toBe(200);
    expect(late.body.deletedAt).not.toBeNull();
    expect(await liveOf('SHOP 551')).toEqual([]);
    expect(await messageOf(item!.messageIds[0]!)).toMatchObject({ status: 'pending' });
  });

  it('a confirm of messages handled on another device names them; its own sent twice does not', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    const [confirmed, ignored] = await readyItems(card.id, [571, 572]);
    const withId = (item: typeof confirmed) => ({
      ...item,
      transaction: { ...item!.transaction, id: newId() },
    });
    const mac = withId(confirmed);
    expect((await api('POST', '/inbox/confirm', mac)).status).toBe(201);
    await api('POST', '/inbox/ignore', { messageIds: ignored!.messageIds });

    // The phone's own entries for the same messages, made offline: each has another id.
    for (const item of [confirmed, ignored]) {
      const late = await api<Err>('POST', '/inbox/confirm', withId(item));
      expect(late.status).toBe(409);
      expect(late.body.error).toMatchObject({ code: 'CONFLICT', field: 'messageIds' });
    }
    expect(await liveOf('SHOP 571', 'SHOP 572')).toHaveLength(1);
    expect((await api('POST', '/inbox/confirm', mac)).status).toBe(200);

    // A refusal for another reason doesn't name the messages.
    const [old] = await readyItems(card.id, [573], '2026-10-10');
    await lockMonth('2026-10');
    const locked = await api<Err>('POST', '/inbox/confirm', withId(old));
    expect(locked.status).toBe(409);
    expect(locked.body.error.field).not.toBe('messageIds');
  });

  it('writes labels with each transaction, and nothing when one is unknown', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    const label = (await api<{ id: string }>('POST', '/labels', { name: 'Inbox trip' })).body;
    const items = await readyItems(card.id, [561, 562]);
    items[0]!.transaction.labelIds = [label.id];
    items[1]!.transaction.labelIds = [newId()];
    const refused = await api<Err>('POST', '/inbox/confirm-many', { items });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatchObject({
      message: 'SHOP 562: Unknown label',
      field: 'labelIds',
    });
    expect(await liveOf('SHOP 561', 'SHOP 562')).toEqual([]);

    const single = await api<Err>('POST', '/inbox/confirm', items[1]);
    expect(single.status).toBe(400);
    expect(await messageOf(items[1]!.messageIds[0]!)).toMatchObject({ status: 'pending' });

    items[1]!.transaction.labelIds = [label.id];
    expect((await api('POST', '/inbox/confirm-many', { items })).status).toBe(201);
    const live = await liveOf('SHOP 561', 'SHOP 562');
    expect(live.map((t) => t.labels)).toEqual([
      [{ id: label.id, name: 'Inbox trip' }],
      [{ id: label.id, name: 'Inbox trip' }],
    ]);
  });
});

describe('POST /api/inbox/unconfirm (Undo of Confirm, v0.38)', () => {
  it('deletes exactly those transactions, returns the messages and logs unconfirmed', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    const items = await readyItems(card.id, [601, 602, 603]);
    const { transactionIds } = (
      await api<{ transactionIds: string[] }>('POST', '/inbox/confirm-many', { items })
    ).body;
    const undo = transactionIds.slice(0, 2);
    const res = await api<{ unconfirmed: number }>('POST', '/inbox/unconfirm', {
      transactionIds: undo,
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ unconfirmed: 2 });
    const live = (await liveOf('SHOP 601', 'SHOP 602', 'SHOP 603')).map((t) => t.id);
    expect(live).toEqual([transactionIds[2]]);
    expect((await txnRow(undo[0]!))?.deleted_at).not.toBeNull();
    for (const item of items.slice(0, 2)) {
      expect(await messageOf(item.messageIds[0]!)).toMatchObject({
        status: 'pending',
        transactionId: null,
        decidedAt: null,
      });
    }
    const events = await eventsFor(items[0]!.messageIds);
    expect(events.map((e) => e.kind)).toEqual(['confirmed', 'unconfirmed']);
    expect(events[1]).toMatchObject({
      transactionId: undo[0],
      proposal: null,
      groupKind: 'single',
      templateIds: ['hdfc-card-spent'],
    });
    // The messages can be confirmed again.
    const again = await api('POST', '/inbox/confirm-many', { items: [items[0]] });
    expect(again.status).toBe(201);
  });

  it('undoes a single Confirm too', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    const [item] = await readyItems(card.id, [651]);
    const txn = (await api<Transaction>('POST', '/inbox/confirm', item)).body;
    expect((await api('POST', '/inbox/unconfirm', { transactionIds: [txn.id] })).status).toBe(200);
    expect(await messageOf(item!.messageIds[0]!)).toMatchObject({ status: 'pending' });
  });

  it('refuses a transaction changed since, merged into, added by hand, or deleted', async () => {
    const card = await createAccount({ name: 'Infinia', type: 'credit_card', last4: '1111' });
    const items = await readyItems(card.id, [701, 702]);
    const [edited, merged] = (
      await api<{ transactionIds: string[] }>('POST', '/inbox/confirm-many', { items })
    ).body.transactionIds as [string, string];

    await api('PATCH', `/transactions/${edited}`, { merchant: 'Edited shop' });
    const r1 = await api<Err>('POST', '/inbox/unconfirm', { transactionIds: [edited] });
    expect(r1.status).toBe(409);
    expect(r1.body.error.message).toMatch(/changed after it was confirmed/);

    const late = shop(702, '2026-12-11');
    await paste([late]);
    await api('POST', '/inbox/merge', {
      messageIds: await pendingIds(late),
      transactionId: merged,
      occurredAt: '2026-12-11T04:30:00.000Z',
    });
    expect((await api('POST', '/inbox/unconfirm', { transactionIds: [merged] })).status).toBe(409);

    const { body: byHand } = await createTxn({
      type: 'expense',
      accountId: card.id,
      amount: 100,
      categoryId: categoryId('Groceries'),
      date: DAY,
    });
    expect((await api('POST', '/inbox/unconfirm', { transactionIds: [byHand.id] })).status).toBe(
      409,
    );

    // All or nothing: one refused id leaves the others as they were.
    const fresh = (await readyItems(card.id, [703]))[0]!;
    const ok = (await api<Transaction>('POST', '/inbox/confirm', fresh)).body;
    expect(
      (await api('POST', '/inbox/unconfirm', { transactionIds: [ok.id, edited] })).status,
    ).toBe(409);
    expect((await txnRow(ok.id))?.deleted_at).toBeNull();

    expect((await api('DELETE', `/transactions/${ok.id}`)).status).toBe(204);
    expect((await api('POST', '/inbox/unconfirm', { transactionIds: [ok.id] })).status).toBe(409);
    expect((await api('POST', '/inbox/unconfirm', { transactionIds: [DAY_ID] })).status).toBe(404);
  });

  it('refuses a transaction in a locked month', async () => {
    const card = await createAccount({
      name: 'Infinia',
      type: 'credit_card',
      last4: '1111',
      openingDate: '2026-01-01',
    });
    const [item] = await readyItems(card.id, [801], '2026-09-12');
    const txn = (await api<Transaction>('POST', '/inbox/confirm', item)).body;
    await lockMonth('2026-09');
    const res = await api<Err>('POST', '/inbox/unconfirm', { transactionIds: [txn.id] });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/locked/);
    expect((await txnRow(txn.id))?.deleted_at).toBeNull();
  });
});

const DAY_ID = '019b0000-0000-7000-8000-00000000dead';
