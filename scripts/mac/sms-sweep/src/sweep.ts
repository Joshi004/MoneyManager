/**
 * The SMS sweep's logic (SPEC §6.7 channel 2, v0.29), kept free of the terminal so it can be
 * tested: the scan window, what is sent, and sending it to `POST /api/inbox`.
 *
 * The server stores one copy of a text within 24 hours of the same time (raw deduplication), and
 * each message is sent with the time it was received, so scanning the same days again, or days
 * the Shortcut already sent, adds nothing. No position is kept on the Mac.
 */
import { InboxMessageInSchema, type InboxPostResult } from '@mm/core';
import type { ChatMessage } from './messages';

/** The most messages `POST /api/inbox` takes per request. */
export const BATCH_SIZE = 100;
/** The longest window the console accepts, in days. */
export const MAX_DAYS = 3650;
const DAY_MS = 86_400_000;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

// ── The scan window ─────────────────────────────────────────────────────────

/** Local midnight `days` days before `now` (0 = today). */
export function sinceMidnight(days: number, now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
}

/**
 * The days to suggest: back to the day of the last scan (so nothing since it is missed), or 1
 * the first time.
 */
export function defaultDays(lastScanAt: string | undefined, now: Date = new Date()): number {
  const last = lastScanAt ? new Date(lastScanAt) : null;
  if (!last || Number.isNaN(last.getTime()) || last > now) return 1;
  const days = Math.round(
    (sinceMidnight(0, now).getTime() - sinceMidnight(0, last).getTime()) / DAY_MS,
  );
  return Math.min(Math.max(days, 0), MAX_DAYS);
}

/** A whole number of days from 0 to MAX_DAYS, or null. An empty answer takes `fallback`. */
export function parseDays(answer: string, fallback: number): number | null {
  const text = answer.trim();
  if (text === '') return fallback;
  if (!/^\d+$/.test(text)) return null;
  const days = Number(text);
  return days <= MAX_DAYS ? days : null;
}

// ── Times ───────────────────────────────────────────────────────────────────

/** Minutes east of UTC on this Mac at that moment (its time zone, daylight saving included). */
export const macOffset = (ms: number): number => -new Date(ms).getTimezoneOffset();

/**
 * ISO 8601 with the UTC offset, to the second, e.g. `2026-12-20T14:03:11+04:00`. Never `Z`:
 * the server reads the offset from it, and `Z` would leave the offset empty (SPEC v0.28).
 */
export function isoWithOffset(ms: number, offsetMin: number = macOffset(ms)): string {
  const local = new Date(Math.floor(ms / 1000) * 1000 + offsetMin * 60_000);
  const abs = Math.abs(offsetMin);
  const sign = offsetMin < 0 ? '-' : '+';
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${local.toISOString().slice(0, 19)}${sign}${hh}:${mm}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');

/** `14 Dec 09:12` in the Mac's time zone; with `weekday`, `Mon 14 Dec 09:12`. */
export function formatLocal(ms: number, weekday = false): string {
  const d = new Date(ms);
  const day = `${d.getDate()} ${MONTHS[d.getMonth()]} ${two(d.getHours())}:${two(d.getMinutes())}`;
  return weekday ? `${WEEKDAYS[d.getDay()]} ${day}` : day;
}

// ── What is sent ────────────────────────────────────────────────────────────

/** One message as `POST /api/inbox` takes it in a list. */
export interface OutgoingMessage {
  channel: 'mac';
  sender?: string;
  body: string;
  receivedAt: string;
}

export interface Candidate {
  message: ChatMessage;
  payload: OutgoingMessage;
}

export interface Prepared {
  /** Pass the filter and the server's checks, oldest first. */
  toSend: Candidate[];
  /** Without a money word, or a one-time code, a future debit or a mandate message. */
  filteredOut: number;
  /** Pass the filter but the server would refuse them (e.g. longer than 2,000 characters). */
  skipped: { message: ChatMessage; reason: string }[];
}

/**
 * Applies the phone filter and checks each message with the server's own schema, so that one
 * message the server would refuse can't fail a whole batch of 100.
 */
export function prepare(
  messages: readonly ChatMessage[],
  filter: RegExp,
  offsetOf: (ms: number) => number = macOffset,
): Prepared {
  const result: Prepared = { toSend: [], filteredOut: 0, skipped: [] };
  for (const message of messages) {
    if (!filter.test(message.text)) {
      result.filteredOut += 1;
      continue;
    }
    const payload: OutgoingMessage = {
      channel: 'mac',
      ...(message.sender ? { sender: message.sender } : {}),
      body: message.text,
      receivedAt: isoWithOffset(message.ms, offsetOf(message.ms)),
    };
    const check = InboxMessageInSchema.safeParse(payload);
    if (check.success) {
      result.toSend.push({ message, payload });
    } else {
      const issue = check.error.issues[0];
      const field = issue?.path.join('.') || 'message';
      result.skipped.push({ message, reason: `${field}: ${issue?.message ?? 'refused'}` });
    }
  }
  return result;
}

export function chunk<T>(list: readonly T[], size: number = BATCH_SIZE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// ── The server ──────────────────────────────────────────────────────────────

/**
 * The app's origin from what the owner typed (`https://` added when left out), or null. Only
 * `https`, except for the local dev server.
 */
export function normalizeServerUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol === 'https:') return url.origin;
  if (url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname)) return url.origin;
  return null;
}

/** The local dev server skips the login check (DESIGN §11), so no token is needed. */
export function isLocalServer(serverUrl: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(serverUrl).hostname);
  } catch {
    return false;
  }
}

/** The Cloudflare Access service token (SPEC §7.5). */
export interface ServiceToken {
  clientId: string;
  clientSecret: string;
}

export type SendErrorKind = 'token' | 'refused' | 'invalid' | 'server' | 'network';

export interface SendOutcome extends InboxPostResult {
  /** Batches the server stored. */
  sentBatches: number;
  /** Set when it stopped early; the batches before it were stored. */
  error?: { kind: SendErrorKind; status?: number; message: string };
}

interface ApiError {
  error?: { code?: string; message?: string };
}

/**
 * Sends the batches in order to `<server>/api/inbox` and adds up the server's answers. Stops at
 * the first failure: what was sent before it is stored, and sending again is safe.
 */
export async function sendAll(
  serverUrl: string,
  token: ServiceToken | null,
  batches: readonly OutgoingMessage[][],
  fetchFn: typeof fetch = fetch,
  onBatch?: (done: number, total: number) => void,
): Promise<SendOutcome> {
  const outcome: SendOutcome = { added: 0, duplicates: 0, sentBatches: 0 };
  const url = `${serverUrl}/api/inbox`; // no trailing slash: the token is accepted only here
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers['CF-Access-Client-Id'] = token.clientId;
    headers['CF-Access-Client-Secret'] = token.clientSecret;
  }

  for (const batch of batches) {
    let res: Response;
    try {
      // Access answers a refused token with a redirect to its login page: don't follow it.
      res = await fetchFn(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ messages: batch }),
        redirect: 'manual',
      });
    } catch (err) {
      const cause = (err as Error & { cause?: Error }).cause?.message ?? (err as Error).message;
      return {
        ...outcome,
        error: { kind: 'network', message: `Couldn't reach ${serverUrl} (${cause})` },
      };
    }
    const isJson = (res.headers.get('content-type') ?? '').includes('application/json');
    const body: unknown = isJson
      ? await res.json().catch(() => null)
      : await res.text().catch(() => '');

    if (res.ok && isJson && isPostResult(body)) {
      outcome.added += body.added;
      outcome.duplicates += body.duplicates;
      outcome.sentBatches += 1;
      onBatch?.(outcome.sentBatches, batches.length);
      continue;
    }
    return { ...outcome, error: classify(res.status, isJson ? (body as ApiError) : null) };
  }
  return outcome;
}

function isPostResult(v: unknown): v is InboxPostResult {
  const r = v as InboxPostResult | null;
  return typeof r?.added === 'number' && typeof r.duplicates === 'number';
}

function classify(status: number, json: ApiError | null): NonNullable<SendOutcome['error']> {
  const message = json?.error?.message;
  if (status >= 300 && status < 400) {
    return {
      kind: 'token',
      status,
      message:
        'Cloudflare Access sent its login page instead of the app: the Client ID or Secret is wrong, or the token has no Service Auth policy',
    };
  }
  if (!json && (status === 401 || status === 403)) {
    return {
      kind: 'token',
      status,
      message:
        'Cloudflare Access refused the service token (wrong Client ID or Secret, or no Service Auth policy)',
    };
  }
  if (status === 401 || status === 403) {
    return {
      kind: 'refused',
      status,
      message: message ?? `The app refused the request (${status})`,
    };
  }
  if (status === 400) {
    return { kind: 'invalid', status, message: message ?? 'The app refused the messages (400)' };
  }
  return {
    kind: 'server',
    status,
    message: message ? `${message} (${status})` : `The app answered ${status}`,
  };
}
