/**
 * Fetching the latest exchange rates from the free sources (SPEC §6.3). Parsing lives in
 * packages/core (fx.ts).
 *
 * Sources (checked 2026-12-18):
 * - jsDelivr currency API `@latest` (mirror: `latest.currency-api.pages.dev`): ~300 currencies
 *   incl. AED and INR; a day's file appears after that day ends (UTC).
 * - Frankfurter (ECB) `latest`: working days only; no AED (derived from the USD peg).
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

/**
 * The latest rates per USD for the wanted currencies: jsDelivr, its mirror, then Frankfurter.
 * Quotes carry the date the source published them for. Throws when every source fails.
 */
export async function fetchLatestRates(
  wanted: readonly string[],
  env: FxSourceEnv,
): Promise<FetchedRates> {
  const currencies = [...new Set(wanted)].filter((c) => c !== 'USD');
  if (currencies.length === 0) return { quotes: [], source: 'none', failures: [] };

  if (env.ENVIRONMENT === 'development' && env.FX_SOURCE === 'fixture') {
    const quotes = currencies
      .filter((c) => FIXTURE_RATES[c])
      .map((c) => ({
        date: todayUtc(),
        currency: c,
        rateScaled: decimalToScaled(FIXTURE_RATES[c]!),
        source: 'fixture' as const,
      }));
    return { quotes, source: 'fixture', failures: [] };
  }

  const failures: string[] = [];
  const jsDelivr = [
    'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json',
    'https://latest.currency-api.pages.dev/v1/currencies/usd.json',
  ];
  for (const url of jsDelivr) {
    try {
      const quotes = parseJsDelivr(await getJson(url), currencies);
      return { quotes, source: 'jsDelivr', failures };
    } catch (e) {
      failures.push(`${new URL(url).host}: ${message(e)}`);
    }
  }
  try {
    const symbols = currencies.filter((c) => c !== 'AED').join(',') || 'EUR';
    const url = `https://api.frankfurter.dev/v1/latest?base=USD&symbols=${symbols}`;
    return {
      quotes: parseFrankfurter(await getJson(url), currencies),
      source: 'Frankfurter',
      failures,
    };
  } catch (e) {
    failures.push(`api.frankfurter.dev: ${message(e)}`);
  }
  throw new Error(`No exchange-rate source answered (${failures.join('; ')})`);
}
