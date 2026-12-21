import { MessageEventInSchema, type RawMessage } from '@mm/core';
import { TEMPLATES_VERSION, buildInbox } from '@mm/parsers';
import { describe, expect, it } from 'vitest';
import { itemEvent, splitMessages, undoEvent, unparsedEvent } from './inbox';

describe('splitMessages', () => {
  it('splits on blank lines and keeps line breaks inside a message', () => {
    expect(splitMessages('one\nline two\n\n  \r\n\r\ntwo\n\n\n')).toEqual(['one\nline two', 'two']);
    expect(splitMessages('  \n ')).toEqual([]);
  });
});

// Synthetic message in a built-in format (R10).
const message: RawMessage = {
  id: '019b0000-0000-7000-8000-0000000000a1',
  channel: 'paste',
  sender: null,
  body: 'Spent Rs.450 On HDFC Bank Card 1111 At SWIGGY On 2026-12-20:13:05:00',
  receivedAt: '2026-12-21T05:00:00.000Z',
  utcOffset: null,
  latitude: null,
  longitude: null,
  status: 'pending',
  transactionId: null,
  decidedAt: null,
};

describe('decision log events', () => {
  const item = buildInbox({ messages: [message], accounts: [], categories: [] }).items[0]!;

  it("proposes the item's own draft, with its templates and spans", () => {
    const event = itemEvent(item);
    expect(event).toMatchObject({
      groupKind: 'single',
      templateIds: ['hdfc-card-spent'],
      parserVersion: TEMPLATES_VERSION,
      editorOpened: false,
    });
    expect(event.proposal?.draft).toEqual(item.draft);
    expect(event.proposal?.missing).toContain('account');
    const amount = event.proposal?.spans[0]?.find((s) => s.field === 'amount');
    expect(message.body.slice(amount!.start, amount!.end)).toBe('450');
    expect(MessageEventInSchema.safeParse(event).success).toBe(true);
  });

  it('an Undo proposes nothing', () => {
    const undo = undoEvent({ ...itemEvent(item), ignoreReason: 'other' });
    expect(undo).toMatchObject({ proposal: null, ignoreReason: null, groupKind: 'single' });
    expect(MessageEventInSchema.safeParse(undo).success).toBe(true);
  });

  it('unparsed messages have no template ids; Add as transaction proposes its blank draft', () => {
    expect(unparsedEvent(['a', 'b'])).toMatchObject({
      groupKind: 'unparsed',
      templateIds: [null, null],
      proposal: null,
    });
    const added = unparsedEvent(['a'], item.draft);
    expect(added.proposal?.spans).toEqual([[]]);
    expect(MessageEventInSchema.safeParse(added).success).toBe(true);
  });
});
