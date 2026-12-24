import { STARTER_CATEGORIES } from '@mm/core';
import { env } from 'cloudflare:workers';
import { vi } from 'vitest';
import { app } from '../src/app';

export const MONTH = '2026-12';
export const DAY = '2026-12-10';

/** Call the API in-process with the test environment's bindings. */
export async function api<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; body: T }> {
  const res = await app.request(
    `/api${path}`,
    {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}

export function categoryId(name: string): string {
  const c = STARTER_CATEGORIES.find((x) => x.name === name);
  if (!c) throw new Error(`No starter category ${name}`);
  return c.id;
}

interface Created {
  id: string;
  [key: string]: unknown;
}

export async function createAccount(over: Record<string, unknown> = {}): Promise<Created> {
  const res = await api<Created>('POST', '/accounts', {
    name: 'HDFC',
    type: 'bank',
    currency: 'INR',
    openingBalance: 100_000_00,
    openingDate: `${MONTH}-01`,
    ...over,
  });
  if (res.status !== 201) throw new Error(`createAccount failed: ${JSON.stringify(res.body)}`);
  return res.body;
}

export async function createTxn(body: Record<string, unknown>) {
  return api<Created & { error?: { code: string; message: string; field?: string } }>(
    'POST',
    '/transactions',
    { date: DAY, ...body },
  );
}

/** Synthetic responses for the exchange-rate sources, keyed by host; others (and omitted ones) answer 503. */
export interface RateStub {
  /** jsDelivr (and its pages.dev mirror): the `usd` map for any requested file, or a status. */
  jsdelivr?: { date: string; usd: Record<string, number> } | number;
  /** Frankfurter: a response body, or a status. */
  frankfurter?: Record<string, unknown> | number;
}

/** Answer outbound fetches with synthetic rates; returns the spy to inspect the URLs called. */
export function stubRates(stub: RateStub) {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const isJsDelivr =
      url.host === 'cdn.jsdelivr.net' || url.host.endsWith('.currency-api.pages.dev');
    const answer = isJsDelivr
      ? stub.jsdelivr
      : url.host === 'api.frankfurter.dev'
        ? stub.frankfurter
        : undefined;
    if (answer === undefined) return new Response('offline in tests', { status: 503 });
    if (typeof answer === 'number') return new Response('stub', { status: answer });
    return json(answer);
  });
}

/** The test database, counting its queries as D1 does: a batch is one. */
export function countingDb() {
  const seen = { queries: 0, statements: 0 };
  const inner = new WeakMap<object, D1PreparedStatement>();
  const wrap = (s: D1PreparedStatement): D1PreparedStatement => {
    const run =
      (method: 'all' | 'raw' | 'run' | 'first') =>
      (...args: unknown[]) => {
        seen.queries += 1;
        return (s[method] as (...a: unknown[]) => unknown)(...args);
      };
    const wrapped = {
      bind: (...values: unknown[]) => wrap(s.bind(...values)),
      all: run('all'),
      raw: run('raw'),
      run: run('run'),
      first: run('first'),
    } as unknown as D1PreparedStatement;
    inner.set(wrapped, s);
    return wrapped;
  };
  const DB = {
    prepare: (query: string) => wrap(env.DB.prepare(query)),
    batch: (statements: D1PreparedStatement[]) => {
      seen.queries += 1;
      seen.statements += statements.length;
      return env.DB.batch(statements.map((s) => inner.get(s) ?? s));
    },
  } as unknown as D1Database;
  return { DB, seen };
}
