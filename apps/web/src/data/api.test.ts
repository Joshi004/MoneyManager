import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, OFFLINE_MESSAGE, request } from './api';
import { resetSessionForTests } from './session';
import * as session from './session';

function respond(res: Partial<Response> | Response) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res));
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof ApiError) return err;
    throw err;
  }
  throw new Error('expected the request to fail');
}

describe('request()', () => {
  beforeEach(() => resetSessionForTests());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('asks Cloudflare Access for a 401 instead of a login redirect', async () => {
    respond(Response.json({ ok: true }));
    await request('GET', '/health');
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(new Headers(init?.headers).get('x-requested-with')).toBe('XMLHttpRequest');
    expect(init?.redirect).toBe('manual');
  });

  it('returns JSON data', async () => {
    respond(Response.json({ ok: true }));
    await expect(request('GET', '/health')).resolves.toEqual({ ok: true });
  });

  it.each<[string, Partial<Response> | Response]>([
    ['a 401 from Access', new Response('', { status: 401 })],
    [
      'a 401 from our login check',
      Response.json({ error: { code: 'UNAUTHORIZED', message: 'Please log in' } }, { status: 401 }),
    ],
    ['a redirect to the login page', { type: 'opaqueredirect', status: 0 } as Partial<Response>],
    ['an HTML login page', new Response('<!doctype html><html>Sign in</html>', { status: 200 })],
  ])('treats %s as an expired session', async (_name, res) => {
    const spy = vi.spyOn(session, 'markSessionExpired');
    respond(res);
    const err = await failure(request('GET', '/accounts'));
    expect(err.code).toBe('SESSION_EXPIRED');
    expect(spy).toHaveBeenCalled();
  });

  it('reports "offline" when the device has no connection', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const err = await failure(request('POST', '/transactions', { body: {} }));
    expect(err.code).toBe('OFFLINE');
    expect(err.message).toBe(OFFLINE_MESSAGE);
  });

  it('reports a network error when online but the server is unreachable', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const err = await failure(request('GET', '/accounts'));
    expect(err.code).toBe('NETWORK');
  });

  it('keeps API error codes and fields', async () => {
    respond(
      Response.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Too long', field: 'name' } },
        { status: 400 },
      ),
    );
    const err = await failure(request('POST', '/accounts', { body: {} }));
    expect(err).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', field: 'name' });
  });
});
