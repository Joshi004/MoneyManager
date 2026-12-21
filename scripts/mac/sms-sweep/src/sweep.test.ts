import { describe, expect, it, vi } from 'vitest';
import type { ChatMessage } from './messages';
import { compileFilter } from './filter';
import {
  BATCH_SIZE,
  chunk,
  defaultDays,
  isLocalServer,
  isoWithOffset,
  normalizeServerUrl,
  parseDays,
  prepare,
  sendAll,
  sinceMidnight,
  type OutgoingMessage,
} from './sweep';

const AT = Date.UTC(2026, 11, 20, 10, 3, 11, 456); // 2026-12-20 10:03:11.456 UTC

describe('isoWithOffset', () => {
  it('writes the local time with its offset, to the second', () => {
    expect(isoWithOffset(AT, 240)).toBe('2026-12-20T14:03:11+04:00');
    expect(isoWithOffset(AT, 330)).toBe('2026-12-20T15:33:11+05:30');
    expect(isoWithOffset(AT, -300)).toBe('2026-12-20T05:03:11-05:00');
  });

  it('writes +00:00 for UTC, never Z (Z would leave the offset empty)', () => {
    expect(isoWithOffset(AT, 0)).toBe('2026-12-20T10:03:11+00:00');
  });

  it("uses the Mac's own offset by default, naming the same moment", () => {
    const iso = isoWithOffset(AT);
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
    expect(Date.parse(iso)).toBe(AT - 456);
  });
});

describe('the scan window', () => {
  const now = new Date(2026, 11, 21, 15, 30);

  it('starts at local midnight N days back (0 = today)', () => {
    expect(sinceMidnight(0, now)).toEqual(new Date(2026, 11, 21));
    expect(sinceMidnight(1, now)).toEqual(new Date(2026, 11, 20));
    expect(sinceMidnight(30, now)).toEqual(new Date(2026, 10, 21));
  });

  it('suggests going back to the day of the last scan, or 1 the first time', () => {
    expect(defaultDays(undefined, now)).toBe(1);
    expect(defaultDays('not a date', now)).toBe(1);
    expect(defaultDays(new Date(2026, 11, 18, 21, 4).toISOString(), now)).toBe(3);
    expect(defaultDays(new Date(2026, 11, 21, 9, 0).toISOString(), now)).toBe(0);
    expect(defaultDays(new Date(2026, 11, 22).toISOString(), now)).toBe(1); // in the future
  });

  it('reads the number of days typed', () => {
    expect(parseDays('', 3)).toBe(3);
    expect(parseDays(' 7 ', 3)).toBe(7);
    expect(parseDays('0', 3)).toBe(0);
    expect(parseDays('-1', 3)).toBeNull();
    expect(parseDays('2.5', 3)).toBeNull();
    expect(parseDays('a week', 3)).toBeNull();
    expect(parseDays('99999', 3)).toBeNull();
  });
});

describe('prepare', () => {
  const filter = compileFilter(
    String.raw`(?is)^(?!.*(?:\botp\b|will be debited)).*\b(?:debit|credit|spent|a/c).+`,
  );
  const msg = (rowId: number, text: string, sender = 'AD-HDFCBK'): ChatMessage => ({
    rowId,
    ms: AT + rowId * 1000,
    sender,
    text,
  });

  it('sends what passes the filter, as channel mac with the time and offset', () => {
    const debit = msg(1, 'Rs.250.00 debited from a/c **1234 on 20-12-26 to VPA shop@upi');
    const result = prepare(
      [
        debit,
        msg(2, '482913 is your OTP to log in. Do not share it.'),
        msg(3, 'Rs.499 will be debited on 25-12 for your plan'),
        msg(4, 'Happy holidays from all of us!'),
        msg(5, 'Spent AED 12.00 on card 5678 at CAFE', ''),
      ],
      filter,
      () => 240,
    );
    expect(result.filteredOut).toBe(3);
    expect(result.skipped).toEqual([]);
    expect(result.toSend.map((c) => c.payload)).toEqual([
      {
        channel: 'mac',
        sender: 'AD-HDFCBK',
        body: debit.text,
        receivedAt: '2026-12-20T14:03:12+04:00',
      },
      // No sender: the field is left out rather than sent empty.
      {
        channel: 'mac',
        body: 'Spent AED 12.00 on card 5678 at CAFE',
        receivedAt: '2026-12-20T14:03:16+04:00',
      },
    ] satisfies OutgoingMessage[]);
  });

  it("skips, with a reason, a message the server would refuse, so it can't fail a batch", () => {
    const long = msg(1, `Rs.1 debited from a/c 1234. ${'x'.repeat(2100)}`);
    const longSender = msg(2, 'Rs.2 debited from a/c 1234', 'S'.repeat(41));
    const result = prepare([long, longSender, msg(3, 'Rs.3 debited from a/c 1234')], filter);
    expect(result.toSend).toHaveLength(1);
    expect(result.skipped.map((s) => s.message.rowId)).toEqual([1, 2]);
    expect(result.skipped[0]?.reason).toMatch(/^body: At most 2,000 characters/);
    expect(result.skipped[1]?.reason).toMatch(/^sender:/);
  });
});

describe('chunk', () => {
  it('splits into batches of 100', () => {
    const list = Array.from({ length: 250 }, (_, i) => i);
    expect(chunk(list).map((b) => b.length)).toEqual([100, 100, 50]);
    expect(chunk([])).toEqual([]);
    expect(BATCH_SIZE).toBe(100);
  });
});

describe('the server address', () => {
  it('keeps the origin, adds https:// and refuses plain http except locally', () => {
    expect(normalizeServerUrl('https://money-manager.example.workers.dev/')).toBe(
      'https://money-manager.example.workers.dev',
    );
    expect(normalizeServerUrl(' money-manager.example.workers.dev/inbox ')).toBe(
      'https://money-manager.example.workers.dev',
    );
    expect(normalizeServerUrl('http://localhost:8787')).toBe('http://localhost:8787');
    expect(normalizeServerUrl('http://money-manager.example.workers.dev')).toBeNull();
    expect(normalizeServerUrl('ftp://example.com')).toBeNull();
    expect(normalizeServerUrl('')).toBeNull();
    expect(isLocalServer('http://localhost:8787')).toBe(true);
    expect(isLocalServer('http://127.0.0.1:8787')).toBe(true);
    expect(isLocalServer('https://money-manager.example.workers.dev')).toBe(false);
  });
});

describe('sendAll', () => {
  const SERVER = 'https://money-manager.example.workers.dev';
  const TOKEN = { clientId: 'abc123.access', clientSecret: 'secret-value' };
  const one = (body: string): OutgoingMessage => ({
    channel: 'mac',
    body,
    receivedAt: '2026-12-20T14:03:11+04:00',
  });
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });

  it('posts each batch with the token and adds up the answers', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(201, { added: 1, duplicates: 2 }))
      .mockResolvedValueOnce(json(201, { added: 0, duplicates: 3 }));
    const progress = vi.fn();
    const outcome = await sendAll(
      SERVER,
      TOKEN,
      [[one('a'), one('b')], [one('c')]],
      fetchFn,
      progress,
    );

    expect(outcome).toEqual({ added: 1, duplicates: 5, sentBatches: 2 });
    expect(progress).toHaveBeenLastCalledWith(2, 2);
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe(`${SERVER}/api/inbox`);
    expect(init).toMatchObject({
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json',
        'CF-Access-Client-Id': 'abc123.access',
        'CF-Access-Client-Secret': 'secret-value',
      },
    });
    expect(JSON.parse(String(init?.body))).toEqual({ messages: [one('a'), one('b')] });
  });

  it('sends no token headers to the local dev server', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(json(201, { added: 1, duplicates: 0 }));
    await sendAll('http://localhost:8787', null, [[one('a')]], fetchFn);
    expect(fetchFn.mock.calls[0]?.[1]?.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('reads a redirect or an HTML 401/403 as Access refusing the token', async () => {
    for (const res of [
      new Response(null, { status: 302, headers: { location: 'https://x.cloudflareaccess.com' } }),
      new Response('<html>Forbidden</html>', {
        status: 403,
        headers: { 'content-type': 'text/html' },
      }),
    ]) {
      const outcome = await sendAll(
        SERVER,
        TOKEN,
        [[one('a')]],
        vi.fn<typeof fetch>().mockResolvedValue(res),
      );
      expect(outcome.error?.kind).toBe('token');
      expect(outcome.sentBatches).toBe(0);
    }
  });

  it("passes on the app's own refusals and validation errors", async () => {
    const refused = await sendAll(
      SERVER,
      TOKEN,
      [[one('a')]],
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          json(401, { error: { code: 'UNAUTHORIZED', message: 'This account is not allowed' } }),
        ),
    );
    expect(refused.error).toEqual({
      kind: 'refused',
      status: 401,
      message: 'This account is not allowed',
    });

    const invalid = await sendAll(
      SERVER,
      TOKEN,
      [[one('a')]],
      vi.fn<typeof fetch>().mockResolvedValue(
        json(400, {
          error: { code: 'VALIDATION_ERROR', message: 'At most 100 messages at a time' },
        }),
      ),
    );
    expect(invalid.error).toMatchObject({
      kind: 'invalid',
      message: 'At most 100 messages at a time',
    });

    const broken = await sendAll(
      SERVER,
      TOKEN,
      [[one('a')]],
      vi.fn<typeof fetch>().mockResolvedValue(new Response('oops', { status: 500 })),
    );
    expect(broken.error).toMatchObject({ kind: 'server', status: 500 });
  });

  it('stops at a network error and reports what the earlier batches stored', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(201, { added: 2, duplicates: 1 }))
      .mockRejectedValueOnce(new TypeError('fetch failed', { cause: new Error('ENOTFOUND') }));
    const outcome = await sendAll(SERVER, TOKEN, [[one('a')], [one('b')], [one('c')]], fetchFn);
    expect(outcome).toMatchObject({ added: 2, duplicates: 1, sentBatches: 1 });
    expect(outcome.error).toMatchObject({ kind: 'network' });
    expect(outcome.error?.message).toContain('ENOTFOUND');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
