import { describe, expect, it } from 'vitest';
import { MESSAGE_EVENT_JSON_MAX } from './constants';
import { buildMessageDataset, changedFields, datasetJsonl } from './message-events';
import { InboxDraftSchema, MessageEventInSchema, type InboxDraft } from './schemas';

// Synthetic data only (R10).
const draft: InboxDraft = {
  type: 'expense',
  accountId: 'acc-card',
  counterAccountId: null,
  amount: 45000,
  currency: 'INR',
  originalAmount: null,
  originalCurrency: null,
  categoryId: 'cat-food',
  merchant: 'Cafe Test',
  note: null,
  refNo: null,
  date: '2026-12-20',
  occurredAt: '2026-12-20T07:30:00.000Z',
  utcOffset: 330,
  latitude: null,
  longitude: null,
  folioId: null,
  quantity: null,
};

describe('changedFields', () => {
  it('is empty when the draft is saved unchanged', () => {
    const { currency: _, ...body } = draft;
    expect(changedFields(draft, { ...body, labelIds: [] } as never)).toEqual([]);
  });

  it('names a changed category', () => {
    expect(changedFields(draft, { ...draft, categoryId: 'cat-groceries' })).toEqual(['categoryId']);
  });

  it('treats absent, null and blank text alike, and trims', () => {
    const result = { ...draft, note: '', merchant: ' Cafe Test ', refNo: undefined };
    expect(changedFields(draft, result)).toEqual([]);
  });

  it('compares moments in UTC', () => {
    const result = { ...draft, occurredAt: '2026-12-20T13:00:00+05:30' };
    expect(changedFields(draft, result)).toEqual([]);
  });

  it('lists several fields in a fixed order', () => {
    const result = { ...draft, type: 'transfer', categoryId: null, counterAccountId: 'acc-bank' };
    expect(changedFields(draft, result)).toEqual(['type', 'counterAccountId', 'categoryId']);
  });
});

describe('MessageEventInSchema', () => {
  const proposal = {
    draft,
    flag: null,
    why: null,
    suggestIgnore: false,
    recordedAs: null,
    missing: [],
    spans: [[]],
  };

  it('accepts an event and defaults editorOpened', () => {
    const parsed = MessageEventInSchema.parse({
      groupKind: 'single',
      templateIds: ['bank-card-spent'],
      parserVersion: 'v1',
      proposal,
    });
    expect(parsed.editorOpened).toBe(false);
  });

  it('refuses a proposal over the size cap', () => {
    const big = {
      ...proposal,
      why: 'x'.repeat(400),
      spans: Array.from({ length: 90 }, () =>
        Array.from({ length: 40 }, (_, i) => ({
          field: 'merchant',
          start: i * 1000,
          end: i * 1000 + 999,
        })),
      ),
    };
    expect(JSON.stringify(big).length).toBeGreaterThan(MESSAGE_EVENT_JSON_MAX);
    const r = MessageEventInSchema.safeParse({
      groupKind: 'single',
      templateIds: [null],
      parserVersion: 'v1',
      proposal: big,
    });
    expect(r.success).toBe(false);
  });

  it('checks the draft for shape', () => {
    expect(InboxDraftSchema.safeParse({ ...draft, amount: 1.5 }).success).toBe(false);
  });
});

// ---------- the dataset ----------

type Obj = Record<string, string | number | null>;
const table = (rows: Obj[]) => {
  const columns = Object.keys(rows[0] ?? { id: null });
  return { columns, rows: rows.map((r) => columns.map((c) => r[c] ?? null)) };
};
const message = (id: string, status: string, extra: Obj = {}): Obj => ({
  id,
  channel: 'paste',
  sender: null,
  body: `Spent Rs.450 at Cafe Test ${id}`,
  body_hash: id,
  received_at: '2026-12-20T07:31:00.000Z',
  utc_offset: 330,
  latitude: null,
  longitude: null,
  status,
  transaction_id: null,
  decided_at: null,
  created_at: '2026-12-20T07:31:00.000Z',
  updated_at: '2026-12-20T07:31:00.000Z',
  deleted_at: null,
  ...extra,
});
const event = (id: string, kind: string, ids: string[], at: string, extra: Obj = {}): Obj => ({
  id,
  kind,
  message_ids_json: JSON.stringify(ids),
  group_kind: 'single',
  template_ids_json: JSON.stringify(ids.map(() => 'bank-card-spent')),
  parser_version: 'v1',
  proposal_json: null,
  result_json: null,
  changed_fields_json: null,
  editor_opened: 0,
  ignore_reason: null,
  transaction_id: null,
  created_at: at,
  updated_at: at,
  deleted_at: null,
  ...extra,
});
const txnRow = (id: string, extra: Obj = {}): Obj => ({
  id,
  date: '2026-12-20',
  type: 'expense',
  account_id: 'acc-card',
  amount: 45000,
  category_id: 'cat-food',
  merchant: 'Cafe Test',
  deleted_at: null,
  ...extra,
});
const proposalJson = (p: Partial<InboxDraft> = {}) =>
  JSON.stringify({
    draft: { ...draft, ...p },
    flag: null,
    why: null,
    suggestIgnore: false,
    recordedAs: null,
    missing: [],
    spans: [[{ field: 'amount', start: 6, end: 12 }]],
  });

describe('buildMessageDataset', () => {
  it('a confirm unchanged from the card: proposal, decision, result, current', () => {
    const lines = buildMessageDataset({
      messages: table([message('m1', 'confirmed', { transaction_id: 't1' })]),
      events: table([
        event('e1', 'confirmed', ['m1'], '2026-12-20T08:00:00.000Z', {
          proposal_json: proposalJson(),
          result_json: JSON.stringify({ type: 'expense', categoryId: 'cat-food' }),
          changed_fields_json: '[]',
          transaction_id: 't1',
        }),
      ]),
      transactions: table([txnRow('t1')]),
    });
    expect(lines).toHaveLength(1);
    const [l] = lines;
    expect(l!.input.messages.map((m) => m.id)).toEqual(['m1']);
    expect(l!.proposal?.templateIds).toEqual(['bank-card-spent']);
    expect(l!.proposal?.spans).toEqual([[{ field: 'amount', start: 6, end: 12 }]]);
    expect(l!.decision).toMatchObject({
      kind: 'confirmed',
      editorOpened: false,
      changedFields: [],
    });
    expect(l!.history).toEqual([]);
    expect(l!.result).toEqual({ type: 'expense', categoryId: 'cat-food' });
    expect(l!.current).toMatchObject({ id: 't1', categoryId: 'cat-food' });
  });

  it('a changed category from the form', () => {
    const [l] = buildMessageDataset({
      messages: table([message('m1', 'confirmed', { transaction_id: 't1' })]),
      events: table([
        event('e1', 'confirmed', ['m1'], '2026-12-20T08:00:00.000Z', {
          proposal_json: proposalJson(),
          result_json: JSON.stringify({ categoryId: 'cat-groceries' }),
          changed_fields_json: '["categoryId"]',
          editor_opened: 1,
          transaction_id: 't1',
        }),
      ]),
      transactions: table([txnRow('t1', { category_id: 'cat-groceries' })]),
    });
    expect(l!.decision).toMatchObject({ editorOpened: true, changedFields: ['categoryId'] });
    expect((l!.proposal?.draft as InboxDraft).categoryId).toBe('cat-food');
  });

  it('a merge', () => {
    const [l] = buildMessageDataset({
      messages: table([message('m1', 'merged', { transaction_id: 't1' })]),
      events: table([
        event('e1', 'merged', ['m1'], '2026-12-20T08:00:00.000Z', {
          proposal_json: proposalJson(),
          result_json: JSON.stringify({ transactionId: 't1' }),
          transaction_id: 't1',
        }),
      ]),
      transactions: table([txnRow('t1')]),
    });
    expect(l!.decision.kind).toBe('merged');
    expect(l!.result).toEqual({ transactionId: 't1' });
    expect(l!.current?.id).toBe('t1');
  });

  it('ignore then Undo: one line, the Undo as decision and the ignore as history', () => {
    const lines = buildMessageDataset({
      messages: table([message('m1', 'pending')]),
      events: table([
        event('e2', 'restored', ['m1'], '2026-12-20T08:00:05.000Z'),
        event('e1', 'ignored', ['m1'], '2026-12-20T08:00:00.000Z', {
          proposal_json: proposalJson(),
        }),
      ]),
      transactions: table([]),
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]!.decision.kind).toBe('restored');
    expect(lines[0]!.history.map((h) => h.kind)).toEqual(['ignored']);
    // The proposal comes from the latest event that had one.
    expect(lines[0]!.proposal).not.toBeNull();
    expect(lines[0]!.current).toBeNull();
  });

  it('confirm then Undo (v0.38): the Undo as decision, nothing current; confirmed again later', () => {
    const confirmed = event('e1', 'confirmed', ['m1'], '2026-12-20T08:00:00.000Z', {
      proposal_json: proposalJson(),
      result_json: JSON.stringify({ type: 'expense', categoryId: 'cat-food' }),
      changed_fields_json: '[]',
      transaction_id: 't1',
    });
    const undone = event('e2', 'unconfirmed', ['m1'], '2026-12-20T08:00:04.000Z', {
      transaction_id: 't1',
    });
    const [l] = buildMessageDataset({
      messages: table([message('m1', 'pending')]),
      events: table([undone, confirmed]),
      transactions: table([txnRow('t1', { deleted_at: '2026-12-20T08:00:04.000Z' })]),
    });
    expect(l!.decision.kind).toBe('unconfirmed');
    expect(l!.history.map((h) => h.kind)).toEqual(['confirmed']);
    expect(l!.proposal).not.toBeNull();
    expect(l!.result).toBeNull();
    expect(l!.current).toBeNull();

    // Confirmed again into a new transaction: that is the decision, both earlier ones history.
    const [again] = buildMessageDataset({
      messages: table([message('m1', 'confirmed', { transaction_id: 't2' })]),
      events: table([
        confirmed,
        undone,
        event('e3', 'confirmed', ['m1'], '2026-12-20T09:00:00.000Z', {
          proposal_json: proposalJson(),
          result_json: JSON.stringify({ type: 'expense' }),
          transaction_id: 't2',
        }),
      ]),
      transactions: table([txnRow('t1', { deleted_at: 'x' }), txnRow('t2')]),
    });
    expect(again!.history.map((h) => h.kind)).toEqual(['confirmed', 'unconfirmed']);
    expect(again!.current?.id).toBe('t2');
  });

  it('a message decided before the log: no proposal, the transaction as result and current', () => {
    const lines = buildMessageDataset({
      messages: table([
        message('m1', 'confirmed', {
          transaction_id: 't1',
          decided_at: '2026-12-01T10:00:00.000Z',
        }),
        message('m2', 'merged', { transaction_id: 't1', decided_at: '2026-12-01T11:00:00.000Z' }),
        message('m3', 'ignored', { decided_at: '2026-12-02T10:00:00.000Z' }),
        message('m4', 'ignored', { decided_at: '2026-12-02T10:00:00.000Z' }),
        message('m5', 'pending'),
      ]),
      events: table([]),
      transactions: table([txnRow('t1')]),
    });
    expect(lines.map((l) => [l.decision.kind, l.input.messages.map((m) => m.id)])).toEqual([
      ['confirmed', ['m1']],
      ['merged', ['m2']],
      ['ignored', ['m3']],
      ['ignored', ['m4']],
    ]);
    expect(lines[0]!.proposal).toBeNull();
    expect(lines[0]!.decision.editorOpened).toBeNull();
    expect(lines[0]!.result).toMatchObject({ id: 't1' });
    expect(lines[0]!.current).toMatchObject({ id: 't1' });
  });

  it('a payment with somebody else’s part is as it was entered', () => {
    const tables = (transactions: Obj[]) => ({
      messages: table([message('m1', 'confirmed', { transaction_id: 't1' })]),
      events: table([]),
      transactions: table(transactions),
      accounts: table([
        { id: 'acc-bank', currency: 'AED' },
        { id: 'acc-owed', currency: 'AED' },
      ]),
    });
    // AED 100 received, 42 of it paid back: stored as a transfer and the income in it.
    const [l] = buildMessageDataset(
      tables([
        txnRow('t1', {
          type: 'transfer',
          account_id: 'acc-owed',
          counter_account_id: 'acc-bank',
          currency: 'AED',
          amount: 100_00,
          counter_amount: 100_00,
          base_amount: 2_300_00,
          counter_base_amount: 2_300_00,
          category_id: null,
          part_of_id: null,
        }),
        txnRow('t2', {
          type: 'income',
          account_id: 'acc-owed',
          currency: 'AED',
          amount: 58_00,
          base_amount: 1_334_00,
          category_id: 'cat-salary',
          part_of_id: 't1',
        }),
      ]),
    );
    expect(l!.current).toMatchObject({
      id: 't1',
      type: 'income',
      accountId: 'acc-bank',
      currency: 'AED',
      amount: 100_00,
      categoryId: 'cat-salary',
      part: { id: 't2', accountId: 'acc-owed', amount: 42_00, baseAmount: 966_00 },
    });
  });

  it('a transaction edited after confirm: result is what was saved, current is today', () => {
    const [l] = buildMessageDataset({
      messages: table([message('m1', 'confirmed', { transaction_id: 't1' })]),
      events: table([
        event('e1', 'confirmed', ['m1'], '2026-12-20T08:00:00.000Z', {
          proposal_json: proposalJson(),
          result_json: JSON.stringify({ amount: 45000 }),
          transaction_id: 't1',
        }),
      ]),
      transactions: table([txnRow('t1', { amount: 46000 })]),
    });
    expect(l!.result).toEqual({ amount: 45000 });
    expect(l!.current?.amount).toBe(46000);
  });

  it('unparsed messages ignored together are one line each, with their own Undo', () => {
    const lines = buildMessageDataset({
      messages: table([message('m1', 'pending'), message('m2', 'pending')]),
      events: table([
        event('e1', 'ignored', ['m1', 'm2'], '2026-12-20T08:00:00.000Z', {
          group_kind: 'unparsed',
          template_ids_json: '[null,null]',
        }),
        event('e2', 'restored', ['m1', 'm2'], '2026-12-20T08:00:03.000Z', {
          group_kind: 'unparsed',
          template_ids_json: '[null,null]',
        }),
      ]),
      transactions: table([]),
    });
    expect(lines).toHaveLength(2);
    for (const l of lines) {
      expect(l.input.messages).toHaveLength(1);
      expect(l.decision.kind).toBe('restored');
      expect(l.history.map((h) => h.kind)).toEqual(['ignored']);
    }
  });

  it('an event from an older app (no proposal) still makes a line', () => {
    const [l] = buildMessageDataset({
      messages: table([message('m1', 'ignored')]),
      events: table([
        event('e1', 'ignored', ['m1'], '2026-12-20T08:00:00.000Z', {
          group_kind: null,
          template_ids_json: null,
          parser_version: null,
        }),
      ]),
      transactions: table([]),
    });
    expect(l!.proposal).toBeNull();
    expect(l!.decision).toMatchObject({ kind: 'ignored', parserVersion: null });
  });

  it('writes JSON Lines', () => {
    const lines = buildMessageDataset({
      messages: table([message('m1', 'ignored'), message('m2', 'ignored')]),
      events: table([]),
      transactions: table([]),
    });
    const text = datasetJsonl(lines);
    expect(text.endsWith('\n')).toBe(true);
    expect(
      text
        .trim()
        .split('\n')
        .map((t) => JSON.parse(t).decision.kind),
    ).toEqual(['ignored', 'ignored']);
    expect(datasetJsonl([])).toBe('');
  });
});
