/**
 * Fetching exchange rates from the free sources (SPEC §6.3). Parsing lives in packages/core
 * (fx.ts).
 *
 * Sources (checked 2026-12-18):
 * - jsDelivr currency API `@latest` (mirror: `latest.currency-api.pages.dev`): ~300 currencies
 *   incl. AED and INR; a day's file appears after that day ends (UTC).
 * - Frankfurter (ECB) `latest`: working days only; no AED (derived from the USD peg).
 * Dated files (Phase 4 month-end rates): jsDelivr `@YYYY-MM-DD`, its mirror
 * `YYYY-MM-DD.currency-api.pages.dev`, and Frankfurter `/v1/YYYY-MM-DD` (v1 is deprecated in
 * favour of v2 but still served).
 */
import { decimalToScaled, parseFrankfurter, parseJsDelivr, type FxQuote } from '@mm/core';

const TIMEOUT_MS = 5_000;

/** Fixed rates for E2E tests (FX_SOURCE=fixture in development). Units per USD. */
const FIXTURE_RATES: Record<string, string> = {
  INR: '85.5',
  AED: '3.6725',
  EUR: '0.92',
  GBP: '0.79',
  JPY: '150',
};

/** The bindings the fetcher reads. */
export interface FxSourceEnv {
  ENVIRONMENT?: string | undefined;
  FX_SOURCE?: string | undefined;
}

export interface FetchedRates {
  quotes: FxQuote[];
  /** Which source answered, for job messages. */
  source: string;
  /** Sources that failed before one answered. */
  failures: string[];
}

export const todayUtc = () => new Date().toISOString().slice(0, 10);

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const useFixture = (env: FxSourceEnv) =>
  env.ENVIRONMENT === 'development' && env.FX_SOURCE === 'fixture';

function fixtureQuotes(currencies: readonly string[], date: string): FxQuote[] {
  return currencies
    .filter((c) => FIXTURE_RATES[c])
    .map((c) => ({
      date,
      currency: c,
      rateScaled: decimalToScaled(FIXTURE_RATES[c]!),
      source: 'fixture' as const,
    }));
}

interface Source {
  url: string;
  name: string;
  parse: (json: unknown) => FxQuote[];
}

/** jsDelivr (`latest` or a date), its mirror, then Frankfurter (`latest` or a date). */
function sources(when: string, currencies: readonly string[]): Source[] {
  const jsDelivr = (json: unknown) => parseJsDelivr(json, currencies);
  const symbols = currencies.filter((c) => c !== 'AED').join(',') || 'EUR';
  return [
    {
      url: `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${when}/v1/currencies/usd.json`,
      name: 'jsDelivr',
      parse: jsDelivr,
    },
    {
      url: `https://${when}.currency-api.pages.dev/v1/currencies/usd.json`,
      name: 'jsDelivr',
      parse: jsDelivr,
    },
    {
      url: `https://api.frankfurter.dev/v1/${when}?base=USD&symbols=${symbols}`,
      name: 'Frankfurter',
      parse: (json) => parseFrankfurter(json, currencies),
    },
  ];
}

/** Try each source in order; the first that answers wins. Throws when every source fails. */
async function fetchFrom(
  when: string,
  wanted: readonly string[],
  env: FxSourceEnv,
): Promise<FetchedRates> {
  const currencies = [...new Set(wanted)].filter((c) => c !== 'USD');
  if (currencies.length === 0) return { quotes: [], source: 'none', failures: [] };
  if (useFixture(env)) {
    const date = when === 'latest' ? todayUtc() : when;
    return { quotes: fixtureQuotes(currencies, date), source: 'fixture', failures: [] };
  }
  const failures: string[] = [];
  for (const { url, name, parse } of sources(when, currencies)) {
    try {
      return { quotes: parse(await getJson(url)), source: name, failures };
    } catch (e) {
      failures.push(`${new URL(url).host}: ${message(e)}`);
    }
  }
  throw new Error(`No exchange-rate source answered (${failures.join('; ')})`);
}

/**
 * The latest rates per USD for the wanted currencies: jsDelivr, its mirror, then Frankfurter.
 * Quotes carry the date the source published them for. Throws when every source fails.
 */
export function fetchLatestRates(
  wanted: readonly string[],
  env: FxSourceEnv,
): Promise<FetchedRates> {
  return fetchFrom('latest', wanted, env);
}

/**
 * Rates per USD published for a past `date` (a month's last day, for month-end rates). Frankfurter
 * answers with the last working day on or before it. Throws when every source fails.
 */
export function fetchRatesOn(
  date: string,
  wanted: readonly string[],
  env: FxSourceEnv,
): Promise<FetchedRates> {
  return fetchFrom(date, wanted, env);
}
