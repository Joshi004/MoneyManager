/**
 * The Inbox API (SPEC §6.7, Phase 9b): storing messages with the 24-hour duplicate rule, the
 * inbox list, and confirm, merge, ignore and restore.
 */
import {
  tableObjects,
  type ExportPage,
  type InboxResponse,
  type RawMessage,
  type Transaction,
  type TransactionDetail,
} from '@mm/core';
import { describe, expect, it } from 'vitest';
import { DAY, api, categoryId, createAccount, createTxn } from './helpers';

type Err = { error: { code: string; message: string } };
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
