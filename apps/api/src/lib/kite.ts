/**
 * Kite Connect client (Phase 8.3; SPEC §6.6 "Stock check against Kite"). Read-only: one login
 * gives one access token, which reads the holdings and is then invalidated. It is never stored
 * or logged. Docs checked 2026-12-19: https://kite.trade/docs/connect/v3/user/ and /portfolio/.
 */

const KITE_LOGIN = 'https://kite.zerodha.com/connect/login';
const KITE_API = 'https://api.kite.trade';
const TIMEOUT_MS = 15_000;

export interface KiteKeys {
  apiKey: string;
  apiSecret: string;
}

export class KiteError extends Error {}

/** The login URL. `state` comes back on the callback (`redirect_params`) to refuse forged ones. */
export function kiteLoginUrl(apiKey: string, state: string): string {
  const params = new URLSearchParams({
    v: '3',
    api_key: apiKey,
    redirect_params: new URLSearchParams({ state }).toString(),
  });
  return `${KITE_LOGIN}?${params}`;
}

/** SHA-256 hex of api_key + request_token + api_secret (POST /session/token). */
export async function kiteChecksum(keys: KiteKeys, requestToken: string): Promise<string> {
  const bytes = new TextEncoder().encode(keys.apiKey + requestToken + keys.apiSecret);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A random hex value for the login's state. */
export function randomState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function kiteCall(path: string, init: RequestInit): Promise<unknown> {
  const headers = new Headers(init.headers);
  headers.set('X-Kite-Version', '3');
  let res: Response;
  try {
    res = await fetch(`${KITE_API}${path}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new KiteError(`Kite didn't answer ${path}: ${(err as Error).message}`);
  }
  const body = (await res.json().catch(() => null)) as {
    status?: string;
    data?: unknown;
    message?: string;
    error_type?: string;
  } | null;
  if (!res.ok || body?.status !== 'success') {
    const why = body?.message
      ? `${body.error_type ?? 'Error'}: ${body.message}`
      : `HTTP ${res.status}`;
    throw new KiteError(`Kite refused ${path} (${why})`);
  }
  return body.data;
}

/**
 * Exchanges the request token for an access token, reads the holdings and invalidates the
 * token, even when reading fails.
 */
export async function readKiteHoldings(keys: KiteKeys, requestToken: string): Promise<unknown[]> {
  const session = (await kiteCall('/session/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      api_key: keys.apiKey,
      request_token: requestToken,
      checksum: await kiteChecksum(keys, requestToken),
    }),
  })) as { access_token?: unknown } | null;
  const accessToken = session?.access_token;
  if (typeof accessToken !== 'string' || !accessToken) {
    throw new KiteError('Kite gave no access token');
  }
  try {
    const holdings = await kiteCall('/portfolio/holdings', {
      method: 'GET',
      headers: { Authorization: `token ${keys.apiKey}:${accessToken}` },
    });
    if (!Array.isArray(holdings)) throw new KiteError('Kite answered holdings without a list');
    return holdings;
  } finally {
    const q = new URLSearchParams({ api_key: keys.apiKey, access_token: accessToken });
    await kiteCall(`/session/token?${q}`, { method: 'DELETE' }).catch((err: unknown) => {
      console.error('Kite session not invalidated:', (err as Error).message);
    });
  }
}

/**
 * E2E only (ENVIRONMENT=development and KITE_SOURCE=fixture): the login skips Kite and the
 * callback reads these synthetic holdings. GAMMA differs from the E2E portfolio (20 shares at
 * ₹128); NEWCO isn't in it.
 */
export const useKiteFixture = (env: { ENVIRONMENT: string; KITE_SOURCE?: string }) =>
  env.ENVIRONMENT === 'development' && env.KITE_SOURCE === 'fixture';

export const FIXTURE_HOLDINGS = [
  {
    tradingsymbol: 'GAMMA',
    exchange: 'NSE',
    isin: 'INE000E2E003',
    quantity: 24,
    t1_quantity: 1,
    average_price: 130,
    last_price: 210,
  },
  {
    tradingsymbol: 'NEWCO',
    exchange: 'BSE',
    isin: 'INE000E2E099',
    quantity: 40,
    t1_quantity: 0,
    average_price: 47.25,
    last_price: 50,
  },
];
