/**
 * The only place the web app talks to the server (R18). Screens use the hooks in this folder.
 */
import type { ApiErrorBody, ErrorCode } from '@mm/core';
import { markSessionExpired } from './session';

export type ClientErrorCode = ErrorCode | 'NETWORK' | 'OFFLINE' | 'SESSION_EXPIRED';

export class ApiError extends Error {
  readonly status: number;
  readonly code: ClientErrorCode;
  readonly field: string | undefined;

  constructor(status: number, code: ClientErrorCode, message: string, field?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

export const OFFLINE_MESSAGE = "You're offline — try again when connected";
export const SESSION_EXPIRED_MESSAGE = 'Session expired — log in again';

type Query = Record<string, string | number | undefined | null>;

function withQuery(path: string, query?: Query): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

function sessionExpired(status: number): ApiError {
  markSessionExpired();
  return new ApiError(status, 'SESSION_EXPIRED', SESSION_EXPIRED_MESSAGE);
}

export async function request<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  options: { body?: unknown; query?: Query; timeoutMs?: number } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    // Cloudflare Access answers 401 (not a redirect to the login page) when it sees this.
    'x-requested-with': 'XMLHttpRequest',
  };
  if (options.body !== undefined) headers['content-type'] = 'application/json';

  let res: Response;
  let text = '';
  try {
    res = await fetch(withQuery(`/api${path}`, options.query), {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      // A redirect here means Access wants a login; never follow it to another origin.
      redirect: 'manual',
      ...(options.timeoutMs ? { signal: AbortSignal.timeout(options.timeoutMs) } : {}),
    });
    // The connection can also end while the answer arrives.
    if (res.status !== 204 && res.type !== 'opaqueredirect') text = await res.text();
  } catch {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ApiError(0, 'OFFLINE', OFFLINE_MESSAGE);
    }
    throw new ApiError(0, 'NETWORK', "Can't reach the server. Check your connection.");
  }

  // 401 from Access or from our own login check, or a redirect to the login page.
  if (res.status === 401 || res.type === 'opaqueredirect') throw sessionExpired(res.status);
  if (res.status === 204) return undefined as T;

  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    // Cloudflare's own error pages are HTML too: the server is busy or down, the login is fine.
    if (res.status === 429 || res.status >= 500) {
      throw new ApiError(res.status, 'INTERNAL', "The server isn't answering. Try again.");
    }
    // An HTML page instead of JSON: the Access login page served in place of the API.
    if (/^\s*</.test(text)) throw sessionExpired(res.status);
    throw new ApiError(res.status, 'INTERNAL', 'The server sent an unexpected response.');
  }
  if (!res.ok) {
    const err = (data as Partial<ApiErrorBody> | undefined)?.error;
    throw new ApiError(
      res.status,
      err?.code ?? 'INTERNAL',
      err?.message ?? `Request failed (${res.status})`,
      err?.field,
    );
  }
  return data as T;
}
