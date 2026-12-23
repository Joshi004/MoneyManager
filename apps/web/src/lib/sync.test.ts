import { newOp, type OutboxOp, type Transaction } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { attentionText, reasonFor, syncLine } from './sync';
import { syncBlock } from './sync-first';
import { discardQuestion, messageText, syncItems } from './sync-items';

const fine = {
  online: true,
  failed: false,
  unloaded: false,
  ago: '5 min ago',
  count: 0,
  attention: 0,
  sending: false,
  late: false,
  pathname: '/transactions',
};
const offline = { ...fine, online: false };

describe('syncLine', () => {
  it('says nothing while all is well, nor for entries sent within a second', () => {
    expect(syncLine(fine)).toBeNull();
    expect(syncLine({ ...fine, count: 1, sending: true })).toBeNull();
    expect(syncLine({ ...fine, count: 1 })).toBeNull();
  });
  it('offline: how old the data is, else what waits', () => {
    expect(syncLine(offline)).toEqual({ text: 'Offline · updated 5 min ago', action: null });
    expect(syncLine({ ...offline, ago: null })?.text).toBe('Offline');
    expect(syncLine({ ...offline, count: 2 })).toEqual({
      text: 'Offline · 2 waiting',
      action: 'open',
    });
    const unloaded = { ...offline, unloaded: true };
    expect(syncLine(unloaded)?.text).toBe('Offline · this page loads when you’re back online');
    expect(syncLine({ ...unloaded, count: 1 })?.text).toBe(
      'Offline · 1 waiting · this page loads when you’re back online',
    );
  });
  it('online: Sending, or waiting with Sync now', () => {
    const late = { ...fine, count: 2, late: true };
    expect(syncLine({ ...late, sending: true })?.text).toBe('Sending 2…');
    expect(syncLine(late)).toEqual({ text: '2 waiting', action: 'sync' });
    expect(syncLine({ ...late, failed: true })?.text).toBe("Couldn't refresh · 2 waiting");
    expect(syncLine({ ...fine, failed: true })).toEqual({
      text: "Couldn't refresh",
      action: 'retry',
    });
  });
  it('an entry that needs attention comes first', () => {
    const line = syncLine({ ...fine, count: 3, late: true, attention: 1, failed: true });
    expect(line).toEqual({ text: '1 entry needs attention', action: 'review' });
    expect(syncLine({ ...offline, count: 2, attention: 2 })?.text).toBe(
      'Offline · 2 entries need attention',
    );
    expect(attentionText(2)).toBe('2 entries need attention');
  });
  it('on pages with the server’s figures, says that waiting entries are not in them', () => {
    for (const pathname of ['/stats', '/net-worth', '/investments/abc', '/months/2026-11']) {
      expect(syncLine({ ...offline, count: 1, pathname })?.text).toBe(
        'Offline · 1 waiting · not in these figures yet',
      );
    }
    expect(syncLine({ ...offline, count: 1, pathname: '/accounts' })?.text).toBe(
      'Offline · 1 waiting',
    );
  });
});

const row = { id: 'a', amount: 420_00, merchant: 'Shop' } as Transaction;
const op = (kind: OutboxOp['kind'], over: Partial<OutboxOp> = {}): OutboxOp => ({
  ...newOp({ opId: kind, kind, entityId: 'a', createdAt: '2026-12-23T00:00:00Z', row }),
  ...over,
});
const refused = (code: string, message = 'November 2026 is locked.') => ({
  state: 'rejected' as const,
  attempts: 1,
  error: { code, message },
});

describe('syncItems', () => {
  it('has one item per transaction, with its latest row', () => {
    const edited = { ...row, merchant: 'Other shop' };
    const [item, other] = syncItems([
      op('create', { attempts: 1 }),
      op('update', { row: edited }),
      op('create', { opId: 'b', entityId: 'b' }),
    ]);
    expect(item).toMatchObject({ id: 'a', kind: 'create', row: edited, refused: null });
    expect(item!.discard.opId).toBe('create');
    expect(item!.canEdit).toBe(true);
    expect(other!.id).toBe('b');
  });
  it('a refused entry can be edited; one deleted elsewhere can only be added again', () => {
    const [locked] = syncItems([op('create', refused('CONFLICT'))]);
    expect(locked).toMatchObject({ canEdit: true, gone: false });
    expect(reasonFor(locked!.refused!)).toBe('November 2026 is locked.');
    const [gone] = syncItems([op('update', refused('NOT_FOUND', 'Transaction not found'))]);
    expect(gone).toMatchObject({ canEdit: false, gone: true });
    expect(reasonFor(gone!.refused!)).toBe('Deleted on another device');
  });
  it('a delete shows what it removes, and dropping it keeps the entry before it', () => {
    const [item] = syncItems([
      op('create', { attempts: 1 }),
      op('delete', { row: null, before: row }),
    ]);
    expect(item).toMatchObject({ kind: 'delete', row, canEdit: false });
    expect(item!.discard.kind).toBe('delete');
  });
  it('server errors again and again need attention, and are still sent', () => {
    const error = { code: 'INTERNAL', message: 'Boom' };
    const [item] = syncItems([op('create', { attempts: 5, error })]);
    expect(reasonFor(item!.refused!)).toMatch(/keeps trying/);
  });
});

describe('syncItems from the Inbox', () => {
  const handled = {
    state: 'rejected' as const,
    attempts: 1,
    error: { code: 'CONFLICT', message: 'x', field: 'messageIds' },
  };
  it('a confirm handled on another device can only be discarded', () => {
    const [item] = syncItems([op('confirm', { messageIds: ['m1'], ...handled })]);
    expect(item).toMatchObject({ canEdit: false, canRetry: false, keeps: false, gone: false });
    expect(reasonFor(item!.refused!)).toBe('Already handled on another device');
    expect(discardQuestion(item!, '₹420 · Shop').description).toMatch(/on another device/);
  });
  it('a confirm refused for another reason can be edited and sent again', () => {
    const [item] = syncItems([op('confirm', { messageIds: ['m1'], ...refused('CONFLICT') })]);
    expect(item).toMatchObject({ canEdit: true, canRetry: true, keeps: false });
    expect(discardQuestion(item!, '₹420 · Shop').description).toBe(
      'It was never recorded. Its message goes back to the Inbox.',
    );
  });
  it('an ignore says which message, and is kept rather than discarded', () => {
    const [item] = syncItems([
      op('ignore', { entityId: 'm1', messageIds: ['m1', 'm2'], row: null }),
    ]);
    expect(item).toMatchObject({ keeps: true, canEdit: false, messageIds: ['m1', 'm2'] });
    expect(messageText([{ sender: 'VM-TEST', body: 'Get 50%\n off' }])).toBe(
      'VM-TEST · Get 50% off',
    );
    expect(
      messageText([
        { sender: null, body: 'x'.repeat(200) },
        { sender: null, body: 'y' },
      ]),
    ).toBe(`${'x'.repeat(89)}… · and 1 more`);
    expect(messageText([])).toBe('A message');
  });
});

describe('syncBlock', () => {
  const clear = { online: true, count: 0, attention: 0, expired: false };
  const text = (over: Partial<typeof clear>) =>
    syncBlock({ ...clear, ...over })?.text('Locking a month');
  it('nothing waits: nothing stands in the way', () => {
    expect(syncBlock(clear)).toBeNull();
    expect(syncBlock({ ...clear, expired: true })).toBeNull();
  });
  it('waiting entries go first, with Sync now; a refused one needs Review', () => {
    expect(text({ count: 1 })).toBe(
      '1 entry is waiting and isn’t in these figures yet. Send it first.',
    );
    expect(text({ count: 2 })).toMatch(/^2 entries are waiting .* Send them first\.$/);
    expect(syncBlock({ ...clear, count: 2 })?.action).toBe('sync');
    expect(syncBlock({ ...clear, count: 2, attention: 1 })?.action).toBe('review');
    expect(text({ count: 2, attention: 1 })).toBe('1 entry needs attention. Settle it first.');
  });
  it('offline it needs a connection; an expired login needs a login', () => {
    expect(text({ online: false, count: 1, attention: 1 })).toBe(
      'You’re offline. Locking a month needs a connection.',
    );
    expect(text({ count: 1, expired: true })).toMatch(/Log in again to send it first/);
    expect(syncBlock({ ...clear, count: 1, expired: true })?.action).toBeNull();
  });
});

describe('discardQuestion', () => {
  const ask = (o: OutboxOp) => discardQuestion(syncItems([o])[0]!, '₹420 · Shop');
  it('names the entry and says what is lost', () => {
    expect(ask(op('create', refused('CONFLICT')))).toEqual({
      title: 'Discard ₹420 · Shop?',
      description: 'It was never recorded.',
    });
    expect(ask(op('create')).description).toBe('It was never recorded.');
    expect(ask(op('create', { attempts: 1 })).description).toMatch(/already has it/);
    expect(ask(op('update', { before: row })).description).toMatch(/Only your change/);
    expect(ask(op('update', refused('NOT_FOUND'))).description).toMatch(/stays deleted/);
  });
});
